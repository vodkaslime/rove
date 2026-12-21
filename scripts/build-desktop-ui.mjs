/** Build the native capability plugins and desktop frame as an ordinary Harness Client plugin. */
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { checkClientCatalog } from './harness-client-catalog.mjs'
import { typertPlugin } from '../packages/plugin-tools/typert.mjs'
const root = fileURLToPath(new URL('..', import.meta.url))
process.chdir(root)
await checkClientCatalog(root)
const require = createRequire(new URL('../vendor/harness-plugin-build/package.json', import.meta.url))
const { build } = await import(pathToFileURL(require.resolve('tsdown')).href)
const generator = createRequire(new URL('../vendor/harness-typert-generator/package.json', import.meta.url))
execFileSync(process.execPath, [generator.resolve('typescript/bin/tsc'), '-b', 'tsconfig.host.json'], { stdio: 'inherit' })
// Dockkit is a Rove-owned browser library. Compile its source declarations before
// the static-linked tsdown pass so a style or interaction change cannot be hidden
// by stale checked-in lib/types artifacts.
execFileSync(process.execPath, [generator.resolve('typescript/bin/tsc'), '-p', 'packages/dockkit/tsconfig.json'], { stdio: 'inherit' })
// Generate from the aggregate root: the editor also has a package-local Host
// checking config, which must not be mistaken for the workspace aggregate.
typertPlugin({ mode: 'workspace', faces: ['host'] }).writeBundle({ dir: root })
await build({ cwd: root, workspace: ['packages/conversation-events'] })
if (!process.argv.includes('--host-only')) {
  await build({ cwd: root, workspace: ['packages/dockkit', 'packages/desktop-client', 'packages/desktop-terminal', 'packages/desktop-integration', 'packages/editor', 'packages/memo', 'packages/media', 'packages/mail', 'apps/desktop'] })
}

if (!process.argv.includes('--host-only')) await import('./build-editor-module.mjs')
if (!process.argv.includes('--host-only')) execFileSync(process.execPath, ['scripts/build-document-recipient.mjs'], { stdio: 'inherit' })
