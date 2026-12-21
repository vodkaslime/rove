import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createRoveRuntime } from '../packages/runtime/dist/index.js'

export const crashHost = (version: string) => `let value = 0; harness.handle('increment', () => ${JSON.stringify(version)} + ':' + ++value); return () => {}`
export const crashClient = (version: string) => `return { inject: ['slots'], apply(ctx) {
  ctx.slots.register({ name: 'rove.workspace', id: 'crash-module' }, function Counter() {
    const [value, setValue] = React.useState('Ready');
    return React.createElement('section', { 'aria-label': 'Recovered counter' },
      React.createElement('strong', null, ${JSON.stringify(version)}),
      React.createElement('output', null, value),
      React.createElement('button', { onClick: async () => setValue(await host.call('increment')) }, 'Increment recovered counter'));
  });
} }`

/** Creates a reviewed update without activating either source half. */
export async function moduleCrashFixture(rootDir: string) {
  const directory = join(rootDir, '.rove/modules/crash-module')
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'crash-module', version: '0.1.0',
    description: 'A crash recovery counter', source: 'generated', scope: 'workspace', capabilities: [], entry: 'index.js', clientEntry: 'client.js' }) + '\n')
  await writeFile(join(directory, 'index.js'), crashHost('old'))
  await writeFile(join(directory, 'client.js'), crashClient('old'))
  await writeFile(join(directory, 'README.md'), 'Keep the user documentation.\n')
  const runtime = await createRoveRuntime({ rootDir, profile: null })
  try {
    const current = await runtime.ctx.modules.inspect('crash-module')
    const draft = await runtime.ctx.modules.proposeSource({ name: 'crash-module', description: 'A crash recovery counter',
      summary: 'Update both halves without losing the user files.', baseDigest: current.digest,
      source: crashHost('new'), clientSource: crashClient('new'), capabilities: [] })
    return { draftId: draft.id, oldDigest: current.digest }
  } finally { await runtime.dispose() }
}

/** The child pauses inside an actual filesystem operation; only the parent kills it. */
export async function pauseModuleInstall(rootDir: string, checkpoint: string, draftId?: string) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./fixtures/module-crash-worker.mjs', import.meta.url)), rootDir, checkpoint, draftId ?? ''],
    { stdio: ['ignore', 'pipe', 'pipe'] })
  const exited = once(child, 'exit')
  let output = ''
  child.stderr.on('data', data => { output += data })
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await new Promise<void>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`Module worker did not reach ${checkpoint}: ${output}`)), 30000)
      child.once('error', reject)
      child.once('exit', (code, signal) => reject(new Error(`Module worker exited (${code}/${signal}): ${output}`)))
      child.stdout.on('data', data => {
        output += data
        if (output.includes(`ROVE_MODULE_CHECKPOINT ${checkpoint}\n`) || checkpoint === 'fail-draft-write' && output.includes('ROVE_MODULE_FAILURE ')) resolve()
      })
    })
  } catch (error) {
    child.kill('SIGKILL')
    await exited
    throw error
  } finally { clearTimeout(timer) }
  return {
    pid: child.pid!,
    kill: async () => { child.kill('SIGKILL'); await exited },
    finish: async () => {
      const [code] = await exited
      if (code !== 0) throw new Error(`Module worker failed: ${output}`)
    },
  }
}

export async function crashModuleInstall(rootDir: string, checkpoint: string, draftId?: string) {
  const worker = await pauseModuleInstall(rootDir, checkpoint, draftId)
  if (checkpoint === 'fail-draft-write') await worker.finish()
  else await worker.kill()
}
