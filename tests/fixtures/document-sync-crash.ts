import { readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createDesktopRuntime } from '../../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../../packages/editor/src/host/documents.js'
import type {} from '../../vendor/harness-sandbox-policy/src/index.js'

const root = process.argv[2]!, runtime = await createDesktopRuntime({ rootDir: root, profile: null })
const settings = JSON.parse(await readFile(join(root, '.sync-crash-config.json'), 'utf8'))
const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
  if (property === 'lstat') return async (...args: Parameters<typeof target.lstat>) => {
    const result = await target.lstat(...args)
    if (args[0] === 'Notes/photo.png' && !result) {
      const directory = join(root, '.rove/documents/sync/originals')
      for (const key of await readdir(directory).catch(() => [])) {
        const original = join(directory, key, 'original'), incoming = join(directory, key, 'incoming')
        if (await stat(original).catch(() => undefined)) {
          await writeFile(join(root, '.sync-checkpoint.json'), JSON.stringify({ original, incoming }))
          await new Promise<void>(() => {})
        }
      }
    }
    return result
  }
  const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
} })
const repository = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
const synchronization = repository.syncScope(settings)
const status = await synchronization.run()
await synchronization.dispose(); await runtime.dispose()
throw new Error('The crash fixture unexpectedly completed: ' + JSON.stringify(status))
