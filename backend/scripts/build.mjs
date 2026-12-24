import { build } from 'esbuild'

// Keep the bundle and all dependencies outside the static output directory.
const result = await build({
  entryPoints: ['src/http.ts'],
  outfile: 'dist/http.mjs',
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node24',
  packages: 'external',
  define: { 'process.env.KRIKBUZZ_HTTP_ONLY': '"true"' },
  metafile: true,
})
const forbidden = ['src/runtime.ts', 'src/websocket/hub.ts', 'src/jobs/commentary.ts']
if (forbidden.some((file) => file in result.metafile.inputs)) {
  throw new Error('Persistent workers must stay out of the HTTP bundle.')
}
console.log('Built dist/http.mjs for Node 24')
