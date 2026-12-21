import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  root: 'renderer',
  base: './',
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [{ find: /^node:module$/, replacement: fileURLToPath(new URL('../../vendor/harness-browser/node-module-stub.ts', import.meta.url)) }],
  },
  define: {
    'process.versions.node': '"0.0.0"',
    'process.execArgv': '[]',
    'process.env.CORDIS_SHARED': 'undefined',
  },
  build: {
    outDir: '../dist/renderer',
    emptyOutDir: true,
  },
})
