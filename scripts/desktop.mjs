import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

const require = createRequire(new URL('../apps/desktop/package.json', import.meta.url))
const application = fileURLToPath(new URL('../apps/desktop', import.meta.url))
const builtFiles = ['dist/electron/main.js', 'dist/renderer/index.html', 'lib/client.js']
if (builtFiles.some(path => !existsSync(resolve(application, path))) || !existsSync(fileURLToPath(new URL('../packages/runtime/dist/index.js', import.meta.url)))) {
  console.error('Rove has not been built. Run pnpm desktop:build once, then pnpm desktop:start. Use pnpm desktop:dev to rebuild and launch after source changes.')
  process.exit(1)
}
const executable = require('electron')
const env = { ...process.env, ROVE_NODE_BINARY: process.env.ROVE_NODE_BINARY ?? process.execPath }
const args = process.argv.slice(2)
const managed = args.indexOf('--managed')
if (managed !== -1) {
  args.splice(managed, 1)
  env.ROVE_RUNTIME_DIR = resolve(env.ROVE_RUNTIME_DIR ?? '.desktop-build/runtime')
}
delete env.ELECTRON_RUN_AS_NODE
const child = spawn(executable, [application, ...args], { stdio: 'inherit', env })
child.once('error', error => { console.error(error); process.exitCode = 1 })
child.once('exit', code => { process.exitCode = code ?? 1 })
