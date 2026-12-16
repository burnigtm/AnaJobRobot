import { build } from 'esbuild'
import { mkdirSync, copyFileSync } from 'node:fs'
mkdirSync('dist/public', { recursive: true })
for (const file of ['index.html', 'rio.svg', 'icon.svg'])
  copyFileSync('src/ui/' + file, 'dist/public/' + file)
await build({
  entryPoints: ['src/server.ts'],
  platform: 'node',
  target: 'node22',
  bundle: true,
  packages: 'external',
  outfile: 'dist/server.cjs',
})
await build({
  entryPoints: ['src/ui/client.tsx'],
  bundle: true,
  external: ['/rio.svg'],
  minify: true,
  jsx: 'automatic',
  loader: { '.woff2': 'file', '.woff': 'file' },
  outdir: 'dist/public',
  define: { 'process.env.NODE_ENV': '"production"' },
})
