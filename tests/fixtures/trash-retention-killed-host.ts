import type {} from '../../vendor/harness-sandbox-policy/src/index.js'
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createDesktopRuntime } from '../../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../../packages/editor/src/host/documents.js'
import { trashRetentionId } from '../../packages/editor/src/shared/trash-retention.js'

const root = process.argv[2]!
if (!root?.includes('rove-trash-retention-desktop-')) throw new Error('Expected a private document Trash workspace.')
const runtime = await createDesktopRuntime({ rootDir: root, dataHome: join(root, 'crash-host-data'), profile: null })
const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
const path = 'Notes/interrupted.md'
await writeFile(join(root, path), '# Retained after interruption\n')
await repo.trashSelection(await repo.previewTrashSelection([path]))
const trashed = (await repo.trash()).entries.find(entry => entry.originalPath === path)!
await writeFile(join(root, '.rove/documents/markdown-trash', trashed.key, 'captured.md'), '# Later changes retained after interruption\n')
const preview = await repo.previewTrashRetention(0), entry = preview.entries.find(entry => entry.originalPath === path)!
if (!entry || entry.files.length < 3) throw new Error('Expected original, captured and manifest copies.')
await writeFile(join(root, 'interrupted-fixture.json'), JSON.stringify({ entry, pid: process.pid }))
await repo.cleanTrash(preview, [trashRetentionId(entry)], () => {
  if (!existsSync(join(root, entry.files[0]!.path))) process.kill(process.pid, 'SIGKILL')
})
await runtime.dispose()
throw new Error('The interruption boundary was not reached.')
