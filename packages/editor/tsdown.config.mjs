import { clientBundle } from '../plugin-tools/client.mjs'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'

const directory = fileURLToPath(new URL('.', import.meta.url))
const styleId = '\0rove-document-styles.mjs'
const mathStyleId = '\0rove-math-styles.mjs'
const technicalWorkerId = '\0rove-technical-worker.mjs'
// The Harness inline loader compiles one sheet. BlockNote's Mantine skin is an
// import graph; bundle that graph before handing its text to our lifecycle owner.
const documentStyles = {
  name: 'rove-document-styles',
  resolveId(source) { return source === 'rove:document-styles' ? styleId : source === 'rove:math-styles' ? mathStyleId : source === 'rove:markdown-technical-worker' ? technicalWorkerId : null },
  async load(id) {
    if (id === technicalWorkerId) {
      // The parser's browser condition decodes entities through document, which
      // does not exist in a Worker. Its default export uses the same entity table.
      const result = await build({ absWorkingDir: directory, entryPoints: ['src/client/markdown-technical-worker.ts'], bundle: true, write: false, minify: true, metafile: true, platform: 'neutral', format: 'iife', logLevel: 'silent' })
      for (const file of Object.keys(result.metafile.inputs)) this.addWatchFile(resolve(directory, file))
      return 'export default ' + JSON.stringify(result.outputFiles[0].text)
    }
    if (id !== styleId && id !== mathStyleId) return null
    const result = await build({ absWorkingDir: directory, stdin: {
      contents: id === styleId ? '@import "@blocknote/core/style.css";\n@import "@blocknote/mantine/style.css";\n@import "react-image-crop/dist/ReactCrop.css";' : '@import "katex/dist/katex.min.css";',
      loader: 'css', resolveDir: directory,
    }, bundle: true, write: false, minify: true, metafile: true, loader: { '.woff2': 'dataurl' }, logLevel: 'silent', plugins: [{
      name: 'rove-formula-fonts', setup(build) {
        build.onLoad({ filter: /katex\.min\.css$/ }, async args => ({ loader: 'css', resolveDir: resolve(args.path, '..'), contents: (await readFile(args.path, 'utf8')).replace(/src:([^;}]+)([;}])/g, (entry, sources, end) => {
          const woff = sources.split(',').find(source => source.includes('.woff2'))
          return woff ? 'src:' + woff + end : entry
        }) }))
      },
    }] })
    for (const file of Object.keys(result.metafile.inputs)) if (file !== '<stdin>') this.addWatchFile(resolve(directory, file))
    // Editing and standalone exports share the same local font payload.
    // Combining it before bundling would embed every font twice in the factory.
    return (id === styleId ? 'import math from "rove:math-styles";\n' : '')
      + 'export default ' + JSON.stringify(result.outputFiles[0].text) + (id === styleId ? ' + math' : '')
  },
}
const preset = clientBundle('@rove/editor', ['src/index.ts'])
export default environment => preset(environment).map(config => config.name === '@rove/editor/client' ? {
  ...config,
  plugins: [documentStyles, ...config.plugins],
  // tsdown 0.22 forces CommonJS resolution to Node even for a browser factory.
  // The original loader requires CommonJS; its dependencies must still use browser exports.
  inputOptions: { ...config.inputOptions, platform: 'browser' },
  // Keep the original loader's one registered factory; it cannot require
  // bundler-generated relative JavaScript chunks from a separate module table.
  outputOptions: { ...config.outputOptions, codeSplitting: false },
  minify: true,
} : {
  ...config, entry: ['lib/types/index.js', 'lib/types/types.js'], clean: false,
  // The original HTTP provider exposes its policy/transport as source subpaths.
  // Compile those unchanged sources into the Host bundle, never load TypeScript
  // in a packaged Electron process or create a parallel network implementation.
  deps: {
    ...config.deps,
    alwaysBundle: specifier => specifier.startsWith('@deepseek-ai/dsh-web-fetch-http/src/') || config.deps.alwaysBundle(specifier),
    neverBundle: specifier => !specifier.startsWith('@deepseek-ai/dsh-web-fetch-http/src/') && config.deps.neverBundle(specifier),
  },
})
