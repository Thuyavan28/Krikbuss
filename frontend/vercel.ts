// The web client and this reverse proxy must use the same public backend.
const value = process.env.VITE_BACKEND_ORIGIN?.trim()
if (!value) throw new Error('Set VITE_BACKEND_ORIGIN to the public HTTPS origin of the match server.')
const backend = new URL(value)
if (backend.protocol !== 'https:' || value.replace(/\/$/, '') !== backend.origin) {
  throw new Error('Use an HTTPS origin such as https://match.example.com without a path or credentials.')
}

export const config = {
  framework: 'vite',
  installCommand: 'npm ci --workspace @krikbuzz/frontend',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  rewrites: [
    { source: '/api/:path*', destination: backend.origin + '/api/:path*' },
    { source: '/(.*)', destination: '/index.html' },
  ],
}
