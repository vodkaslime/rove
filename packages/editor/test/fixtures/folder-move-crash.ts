import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createDesktopRuntime } from '../../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../../src/host/documents.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const root = process.argv[2]!, runtime = await createDesktopRuntime({ rootDir: root, profile: null })
await mkdir(join(root, 'Notes/Source/empty'), { recursive: true })
await writeFile(join(root, 'Notes/Source/note.md'), '# Source\n![Media](media.bin)\n')
await writeFile(join(root, 'Notes/Source/media.bin'), Buffer.from([0, 255, 4]))
await writeFile(join(root, 'Notes/Source/other.bin'), Buffer.from([3, 0, 1]))
await writeFile(join(root, 'index.md'), '[Source](Notes/Source/note.md)\n')
let key = ''
const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
  if (property === 'readByteRange') return async (...args: Parameters<typeof target.readByteRange>) => {
    if (target.processPath(args[0]).endsWith('-captured')) {
      await writeFile(join(root, '.folder-captured.json'), JSON.stringify({ key }))
      process.send?.({ key })
      await new Promise<void>(() => {})
    }
    const result = await target.readByteRange(...args); return result
  }
  const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
} })
const repo = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
const plan = await repo.previewFolderMove('Notes/Source', 'Notes/Destination'); key = plan.key
await repo.applyLibraryMove(key)
throw new Error('The folder crash fixture unexpectedly completed.')
