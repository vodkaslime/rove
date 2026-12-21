/** Watch one compiler face and refresh its artifacts through Harness's original Typert hook. */
import { createRequire } from 'node:module'
import { typertPlugin } from '@deepseek-ai/dsh-typert-generator/tsdown'

const require = createRequire(import.meta.url)
const generator = createRequire(require.resolve('@deepseek-ai/dsh-typert-generator/package.json'))
const ts = generator('typescript')
const face = process.argv[2]
if (face !== 'host' && face !== 'client') throw new Error('Expected compiler face: host or client')

let hasErrors = false
let needsReflection = true
const report = diagnostic => ts.sys.write(`[${face}] ` + ts.formatDiagnostics([diagnostic], {
  getCurrentDirectory: ts.sys.getCurrentDirectory,
  getCanonicalFileName: file => file,
  getNewLine: () => ts.sys.newLine,
}))
const host = ts.createSolutionBuilderWithWatchHost(ts.sys, undefined, diagnostic => {
  if (diagnostic.category === ts.DiagnosticCategory.Error) hasErrors = true
  report(diagnostic)
}, report, diagnostic => {
  // TypeScript's public watch callback reports diagnostic codes, not a reliable
  // error-count argument in solution mode. Never parse localized console text.
  if (diagnostic.code === 6031 || diagnostic.code === 6032) hasErrors = false
  report(diagnostic)
  if ((diagnostic.code !== 6193 && diagnostic.code !== 6194) || hasErrors || !needsReflection) return
  needsReflection = false
  try {
    // Each original hook caches its analysis. A fresh compiler cycle needs a
    // fresh hook; unchanged generated declarations do not count as a new emit.
    typertPlugin({ mode: 'workspace', faces: [face] }).writeBundle({ dir: process.cwd() })
    console.log(`${face === 'host' ? 'Host' : 'Client'} API artifacts refreshed.` +
      (face === 'host' ? ' Restart Rove to load changed Host contracts.' : ' Client HMR will load the updated declarations.'))
  } catch (error) {
    console.error(`${face === 'host' ? 'Host' : 'Client'} API generation failed: ${error instanceof Error ? error.message : String(error)}`)
  }
})
host.afterProgramEmitAndDiagnostics = () => { needsReflection = true }
const builder = ts.createSolutionBuilderWithWatch(host, [`tsconfig.${face}.json`], {
  watch: true, preserveWatchOutput: true,
}, {
  watchFile: ts.WatchFileKind.FixedPollingInterval,
  watchDirectory: ts.WatchDirectoryKind.FixedPollingInterval,
})
process.once('SIGINT', () => builder.close())
process.once('SIGTERM', () => builder.close())
builder.build()
