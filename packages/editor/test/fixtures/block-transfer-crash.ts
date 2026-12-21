import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createDesktopRuntime } from '../../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../../src/host/documents.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type { BlockTransferRequest } from '../../src/shared/document-block-transfer.js'

const root = process.argv[2]!, runtime = await createDesktopRuntime({ rootDir: root, profile: null })
const markdown = process.argv[3] === 'markdown', destinationPath = markdown ? 'destination.md' : 'Notes/destination.rove.json'
let key = ''
const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
  if (property === 'writeText') return async (...args: Parameters<typeof target.writeText>) => {
    const result = await target.writeText(...args)
    if (target.processPath(args[0]) === join(root, destinationPath)) {
      await writeFile(join(root, 'published.json'), JSON.stringify({ key }))
      await new Promise<void>(() => {})
    }
    return result
  }
  const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
} })
const repo = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
let request: BlockTransferRequest
if (markdown) {
  const source = await runtime.ctx.fs.resolve('source.md', { cwd: root }), destination = await runtime.ctx.fs.resolve(destinationPath, { cwd: root })
  const bytes = await runtime.ctx.fs.readBytes(source, undefined, 1024 * 1024)
  request = { kind: 'move', source: 'source.md', sourceVersion: (await runtime.ctx.fs.stat(source))!.version,
    destination: destinationPath, destinationVersion: (await runtime.ctx.fs.stat(destination))!.version,
    ids: [], range: { from: 0, to: new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes).length } }
} else {
  const source = await repo.open('Notes/source.rove.json'), destination = await repo.open(destinationPath)
  request = { kind: 'move', source: source.path, sourceVersion: source.version, destination: destination.path, destinationVersion: destination.version, ids: ['group'] }
}
const preview = await repo.previewBlockTransfer(request)
key = preview.key
await repo.applyBlockTransfer(key)
throw new Error('The crash fixture unexpectedly completed.')
