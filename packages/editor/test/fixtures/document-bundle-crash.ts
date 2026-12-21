import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createDesktopRuntime } from '../../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../../src/host/documents.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const root = process.argv[2]!, runtime = await createDesktopRuntime({ rootDir: root, profile: null })
const ref = await runtime.ctx.attachments.saveFile({ data: await readFile(join(root, '.bundle-fixture.zip')), name: 'collection.zip' })
const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
  if (property === 'writeText') return async (...args: Parameters<typeof target.writeText>) => {
    const result = await target.writeText(...args), path = target.processPath(args[0])
    if (path.includes('/Imported-') && path.endsWith('.md')) {
      await writeFile(join(root, '.bundle-checkpoint.json'), JSON.stringify({ path }))
      await new Promise<void>(() => {})
    }
    return result
  }
  const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
} })
const repository = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
await repository.importBundle(ref, 'Notes')
throw new Error('The crash fixture unexpectedly completed.')
