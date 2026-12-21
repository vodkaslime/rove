import { build } from 'esbuild'
import { resolve, dirname, relative } from 'node:path'
import { mkdir, writeFile, readdir, readFile, unlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = resolve(import.meta.dirname, '..'), directory = resolve(root, 'packages/editor')
const outdir = resolve(root, process.argv[2] ?? 'packages/editor/lib/recipient')
let previousOutputs = []
try { previousOutputs = Object.keys(JSON.parse(await readFile(resolve(outdir, 'build-inputs.json'), 'utf8')).outputs) }
catch (error) { if (error.code !== 'ENOENT') throw error }
const require = createRequire(resolve(directory, 'package.json')), pdfRoot = dirname(require.resolve('pdfjs-dist/package.json'))
const additional = new Set([fileURLToPath(import.meta.url), resolve(root, 'pnpm-lock.yaml'), resolve(directory, 'package.json'), resolve(pdfRoot, 'LICENSE')])
const pdfAssets = {}, notices = []
notices.push(await readFile(resolve(pdfRoot, 'LICENSE'), 'utf8'))
for (const [kind, folder] of [['cMapUrl', 'cmaps'], ['standardFontDataUrl', 'standard_fonts'], ['wasmUrl', 'wasm']]) {
  pdfAssets[kind] = {}
  for (const name of (await readdir(resolve(pdfRoot, folder))).sort()) {
    const bytes = await readFile(resolve(pdfRoot, folder, name))
    additional.add(resolve(pdfRoot, folder, name))
    if (name.startsWith('LICENSE')) notices.push(folder + '/' + name + '\n' + bytes.toString())
    else pdfAssets[kind][name] = bytes.toString('base64')
  }
}
await mkdir(outdir, { recursive: true })
const result = await build({ absWorkingDir: directory, entryPoints: ['src/recipient/index.tsx'], outdir, entryNames: 'app', assetNames: 'assets/[name]-[hash]', chunkNames: 'assets/[name]-[hash]',
  bundle: true, splitting: true, format: 'esm', platform: 'browser', target: 'chrome130', jsx: 'automatic', minify: true, metafile: true,
  define: { 'process.env.NODE_ENV': '"production"', __DSH_PDFJS_ASSETS__: JSON.stringify(pdfAssets) }, loader: { '.woff2': 'file', '.woff': 'file', '.ttf': 'file' },
  banner: { js: ['//! Original PDF.js license notices', ...notices.join('\n\n').split('\n').map(line => '// ' + line)].join('\n') },
  alias: { '@deepseek-ai/dsh-client-locale/client': resolve(root, 'vendor/harness-client-locale/src/client/index.ts'), react: resolve(directory, 'node_modules/react'), 'pdfjs-dist': pdfRoot },
  plugins: [{ name: 'original-editor-assets', setup(builder) {
    builder.onResolve({ filter: /^rove:recipient-pdf$/ }, args => ({ path: args.path, namespace: 'recipient-pdf' }))
    builder.onLoad({ filter: /.*/, namespace: 'recipient-pdf' }, () => ({ contents: `export { openPdf } from './vendor/harness-client-ui-sidebar-documentpreview/src/client/pdf/runtime.ts'; export { renderPdfPage } from './vendor/harness-client-ui-sidebar-documentpreview/src/client/pdf/document.ts';`, loader: 'ts', resolveDir: root }))
    builder.onResolve({ filter: /^pdfjs-dist\/build\/pdf.worker.min.mjs\?raw$/ }, () => ({ path: resolve(pdfRoot, 'build/pdf.worker.min.mjs'), namespace: 'pdf-worker' }))
    builder.onLoad({ filter: /.*/, namespace: 'pdf-worker' }, async args => { additional.add(args.path); return { contents: 'export default ' + JSON.stringify(await readFile(args.path, 'utf8')), loader: 'js', watchFiles: [args.path] } })
    builder.onResolve({ filter: /^rove:(math-styles|markdown-technical-worker)$/ }, args => ({ path: args.path, namespace: 'editor-assets' }))
    builder.onLoad({ filter: /.*/, namespace: 'editor-assets' }, async args => {
      const worker = args.path.endsWith('worker')
      const result = await build({ absWorkingDir: directory, ...(worker ? { entryPoints: ['src/client/markdown-technical-worker.ts'] } : { stdin: { contents: '@import "katex/dist/katex.min.css";', loader: 'css', resolveDir: directory } }),
        bundle: true, write: false, minify: true, platform: 'neutral', format: 'iife', loader: { '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl' }, logLevel: 'silent', metafile: true })
      const watchFiles = Object.keys(result.metafile.inputs).filter(path => path !== '<stdin>').map(path => resolve(directory, path))
      for (const path of watchFiles) additional.add(path)
      return { contents: 'export default ' + JSON.stringify(result.outputFiles[0].text), loader: 'js', resolveDir: directory, watchFiles }
    })
    builder.onLoad({ filter: /\.module\.css$/ }, async args => ({ contents: await (await import('node:fs/promises')).readFile(args.path, 'utf8'), loader: 'local-css', resolveDir: dirname(args.path) }))
  } }],
})
// Remove only previously recorded outputs inside the generated asset directory.
const generated = new Set(Object.keys(result.metafile.outputs).map(path => resolve(directory, path)))
for (const previous of previousOutputs) {
  const path = resolve(directory, previous)
  if (dirname(path) === resolve(outdir, 'assets') && !generated.has(path)) await unlink(path).catch(error => { if (error.code !== 'ENOENT') throw error })
}
await writeFile(resolve(outdir, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rove</title><link rel="icon" href="data:,"><link rel="stylesheet" href="./app.css"></head><body data-ds-dark-theme><div id="root"></div><script type="module" src="./app.js"></script></body></html>')
// Only public artifacts from this build can be cached. Integrity checks reject
// incomplete deployments; worker changes also receive a distinct cache version.
const assets = await Promise.all([...generated, resolve(outdir, 'index.html')].sort().map(async path => ({
  path: '/share/' + relative(outdir, path).split('\\').join('/'),
  integrity: 'sha256-' + createHash('sha256').update(await readFile(path)).digest('base64'),
})))
const workerPaths = ['src/recipient/offline-worker.ts', 'src/recipient/offline-policy.ts'].map(path => resolve(directory, path))
const versionHash = createHash('sha256').update(JSON.stringify(assets))
for (const path of workerPaths) { additional.add(path); versionHash.update(await readFile(path)) }
await build({ absWorkingDir: directory, entryPoints: ['src/recipient/offline-worker.ts'], outfile: resolve(outdir, 'offline-worker.js'),
  bundle: true, format: 'iife', platform: 'browser', target: 'chrome130', minify: true,
  define: { __RECIPIENT_SHELL__: JSON.stringify({ version: versionHash.digest('hex'), assets }) },
})
await writeFile(resolve(outdir, 'build-inputs.json'), JSON.stringify(result.metafile, null, 2) + '\n')
for (const path of Object.keys(result.metafile.inputs)) if (!/^(?:<define:|editor-assets:|recipient-pdf:|pdf-worker:)/.test(path)) additional.add(resolve(directory, path))
const inputHashes = Object.fromEntries(await Promise.all([...additional].sort().map(async path => [relative(root, path), createHash('sha256').update(await readFile(path)).digest('hex')])))
await writeFile(resolve(outdir, 'source-inputs.json'), JSON.stringify(inputHashes, null, 2) + '\n')
console.log(JSON.stringify({ outdir, inputs: Object.keys(result.metafile.inputs).length, outputs: Object.keys(result.metafile.outputs).length }))
