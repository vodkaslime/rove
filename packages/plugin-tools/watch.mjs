/** Harness's watcher and tsdown workspace mode build both plugin faces and CSS. */
import { watchClientPlugins } from '@rove/harness-plugin-build/watch'

const root = process.cwd()
// Compiler watchers own Typert writes; SDK hooks still lower Host decorators.
process.env.ROVE_PLUGIN_API_WATCH = '1'
// The original preset's unselected face includes Host and Client outputs.
// Include Host-only packages through tsdown's ordinary workspace glob too.
const workspace = ['packages/*/*', 'packages/*', 'apps/*', 'vendor/*']
await watchClientPlugins(root, workspace, Number(process.argv[2]))
console.log(`Plugin watcher ready: ${workspace.join(', ')}`)
