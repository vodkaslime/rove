import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import { createDesktopRuntime } from '../../../runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../../src/host/documents.js'

const root = process.argv[2]!, runtime = await createDesktopRuntime({ rootDir: root, profile: null })
await mkdir(join(root, 'docs'), { recursive: true }); await mkdir(join(root, 'Notes'), { recursive: true })
await writeFile(join(root, 'docs/a.md'), '# A\n[Outside](../outside.md)\n')
await writeFile(join(root, 'docs/image.svg'), '<svg/>'); await writeFile(join(root, 'z-index.md'), '[A](docs/a.md)\n')
await rename(join(root, 'docs'), join(root, 'Notes/Moved'))
let key = ''
const fs = new Proxy(runtime.ctx.fs, { get(target, property) {
  if (property === 'writeText') return async (...args: Parameters<FileSystem['writeText']>) => {
    if (target.processPath(args[0]) === join(root, 'z-index.md')) {
      await writeFile(join(root, '.repair-ready.json'), JSON.stringify({ key }))
      await new Promise(() => setInterval(() => {}, 1000))
    }
    return target.writeText(...args)
  }
  const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value
} })
const repo = new DocumentRepository(fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
key = (await repo.previewExternalFolder('docs', 'Notes/Moved')).key
await repo.applyLibraryMove(key)
await runtime.dispose()
