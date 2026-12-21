import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createDesktopRuntime } from '../../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../../src/host/documents.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const root = process.argv[2]!, runtime = await createDesktopRuntime({ rootDir: root, profile: null })
const initial = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
const ref = await runtime.ctx.attachments.saveFile({ data: Buffer.from('Verified original bytes'), name: 'original.txt' })
const asset = await initial.importAsset(ref, 'text/plain')
await writeFile(join(root, asset.path), 'Captured damaged bytes')
const observed = await initial.inspectAsset(asset.path)
const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
  if (property === 'readByteRange') return async (...args: Parameters<typeof target.readByteRange>) => {
    if (target.processPath(args[0]).endsWith('/original')) {
      await writeFile(join(root, 'captured.json'), JSON.stringify({ path: asset.path }))
      await new Promise<void>(() => {})
    }
    return target.readByteRange(...args)
  }
  const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
} })
const interrupted = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
await interrupted.repairAsset(asset.path, observed.version!, observed.digest!, ref, 'text/plain')
throw new Error('The crash fixture unexpectedly completed.')
