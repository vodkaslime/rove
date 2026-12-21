#!/usr/bin/env node
/** Run Harness's ordered Host/Typert/Client compilation with its own tools. */
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const command = process.argv[2]
const args = process.argv.slice(3)
const poll = args[0] === undefined || args[0] === '--poll' ? 500 : Number(args[0]?.replace(/^--poll=/, ''))
const children = new Set()
let stopping = false
const stop = () => {
  stopping = true
  for (const child of children) child.kill('SIGTERM')
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
if (!['build', 'dev'].includes(command) || (command === 'build' && args.length) ||
    (command === 'dev' && (args.length > 1 || (args[0] !== undefined && !/^--poll(?:=\d+)?$/.test(args[0])) || !Number.isSafeInteger(poll) || poll < 1))) {
  console.error('Usage: rove-plugin build | dev [--poll[=milliseconds]]\nRun from the plugin workspace containing tsconfig.host.json and tsconfig.client.json.')
  process.exitCode = 1
} else {
  try {
    const generator = createRequire(require.resolve('@deepseek-ai/dsh-typert-generator/package.json'))
    const preset = createRequire(require.resolve('@rove/harness-plugin-build/package.json'))
    const compiler = generator.resolve('typescript/bin/tsc')
    const manifestPath = preset.resolve('tsdown/package.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    const bundler = resolve(dirname(manifestPath), typeof manifest.bin === 'string' ? manifest.bin : manifest.bin.tsdown)
    for (const face of ['host', 'client']) {
      if (face === 'client') await run(fileURLToPath(new URL('./reflect-client.mjs', import.meta.url)), [])
      await run(compiler, ['-b', `tsconfig.${face}.json`])
      await run(bundler, ['--env.DSH_BUILD_FACE', face])
    }
    if (command === 'dev' && !stopping) {
      console.log('Watching Host/Client source, API declarations and styles. Launch Rove with ROVE_PLUGIN_DEV=1 and this workspace’s ROVE_PLUGIN_CONFIG. Host implementation changes reload their plugin and reset its local state. Host API changes require restarting Rove; package and manifest changes require restarting development.')
      const stages = [
        run(fileURLToPath(new URL('./compile-watch.mjs', import.meta.url)), ['host'], true),
        run(fileURLToPath(new URL('./compile-watch.mjs', import.meta.url)), ['client'], true),
        run(fileURLToPath(new URL('./watch.mjs', import.meta.url)), [String(poll)], true),
      ]
      try { await Promise.all(stages) }
      catch (error) {
        if (!stopping) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1 }
      }
      finally { stop(); await Promise.allSettled(stages) }
    }
  } catch (error) {
    if (!stopping) {
      console.error(error instanceof Error ? error.message : String(error))
      process.exitCode = 1
    }
  }
}

function run(entry, args, watch = false) {
  return new Promise((resolve, reject) => {
    if (stopping) { resolve(); return }
    const child = spawn(process.execPath, [entry, ...args], { stdio: 'inherit' })
    children.add(child)
    child.once('error', error => { children.delete(child); reject(error) })
    child.once('close', (code, signal) => {
      children.delete(child)
      if (stopping || (!watch && code === 0)) resolve()
      else reject(new Error(`${watch ? 'Plugin watcher stopped; the build chain is no longer live' : 'Plugin build failed'} (${code ?? signal})`))
    })
  })
}
