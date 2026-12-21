import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createDesktopRuntime } from '../../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../../src/host/documents.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const root = process.argv[2]!, runtime = await createDesktopRuntime({ rootDir: root, profile: null })
const initial = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
await initial.importAsset(await runtime.ctx.attachments.saveFile({ data: Buffer.from('Remaining reviewed copy'), name: 'crash.txt' }), 'text/plain')
const references = { references: [], errors: [] }, signal = new AbortController().signal
const moved = await initial.cleanAttachments((await initial.previewAttachmentCleanup(references, signal)).files, references, signal)
const key = moved.moved[0]!, directory = join(root, '.rove/documents/attachment-trash', key)
const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
  if (property === 'readByteRange') return async (...args: Parameters<typeof target.readByteRange>) => {
    if (target.processPath(args[0]) === join(directory, 'reviewed') && JSON.parse(await readFile(join(directory, 'entry.json'), 'utf8')).deleting) {
      await writeFile(join(root, 'deletion-checkpoint.json'), JSON.stringify({ key }))
      await new Promise<void>(() => {})
    }
    return target.readByteRange(...args)
  }
  const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
} })
const interrupted = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
await interrupted.deleteAttachmentTrash((await interrupted.previewAttachmentTrashDeletion(0, references, signal)).entries, references, signal)
throw new Error('The deletion crash fixture unexpectedly completed.')
