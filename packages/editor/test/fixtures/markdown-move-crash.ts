import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createDesktopRuntime } from '../../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../../src/host/documents.js'
import type {} from '@deepseek-ai/dsh-sandbox-policy'

const root = process.argv[2]!, runtime = await createDesktopRuntime({ rootDir: root, profile: null })
await writeFile(join(root, 'source.md'), '# Source\n')
await writeFile(join(root, 'backlink.md'), '[Source](source.md)\n')
let key = ''
const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
  if (property === 'readBytes') return async (...args: Parameters<typeof target.readBytes>) => {
    if (target.processPath(args[0]).endsWith('/original.md')) {
      await writeFile(join(root, 'captured.json'), JSON.stringify({ key }))
      await new Promise<void>(() => {})
    }
    return target.readBytes(...args)
  }
  const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
} })
const repo = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
const version = (await fs.stat(await fs.resolve('source.md', { cwd: root })))!.version
const preview = await repo.previewMarkdownMove('source.md', version, 'archive/moved.md'); key = preview.key
await repo.applyMarkdownMove(key)
throw new Error('The crash fixture unexpectedly completed.')
