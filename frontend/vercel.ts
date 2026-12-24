// Public HTTP and live service origins are set at build time.
const value = process.env.VITE_BACKEND_ORIGIN?.trim()
if (!value) throw new Error('Set VITE_BACKEND_ORIGIN to the public HTTPS origin of the API.')
const backend = new URL(value)
if (backend.protocol !== 'https:' || value.replace(/\/$/, '') !== backend.origin) {
  throw new Error(
    'Use an HTTPS origin such as https://match.example.com without a path or credentials.',
  )
}
const realtime = process.env.VITE_REALTIME_ORIGIN?.trim()
const persistentRoutes: { source: string; destination: string }[] = []
if (realtime) {
  const host = new URL(realtime)
  if (host.protocol !== 'https:' || host.origin !== realtime.replace(/\/$/, '')) {
    throw new Error('VITE_REALTIME_ORIGIN must be a public HTTPS origin without credentials or a path.')
  }
  // The producer owns the live metrics and accepts the full 5 MiB photo limit.
  for (const source of ['/api/matches/demo/admin', '/api/me/photo']) {
    persistentRoutes.push({ source, destination: host.origin + source })
  }
}

export const config = {
  framework: 'vite',
  installCommand: 'npm ci --include=dev --include=optional',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  rewrites: [
    ...persistentRoutes,
    { source: '/api/:path*', destination: backend.origin + '/api/:path*' },
    { source: '/(.*)', destination: '/index.html' },
  ],
}
