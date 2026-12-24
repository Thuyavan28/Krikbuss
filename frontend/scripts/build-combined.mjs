import { build } from 'vite'

// Express serves both the bundle and the API on a single, runtime-selected port.
process.env.VITE_API_URL = '/'
process.env.VITE_REALTIME_ORIGIN = ''
await build()
