import type {} from '../../vendor/harness-sandbox-policy/src/index.js'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createDesktopRuntime } from '../../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../../packages/editor/src/host/documents.js'

const root = process.argv[2]!
if (!root?.includes('history-retention-workspace-')) throw new Error('Expected a private retention workspace.')
const runtime = await createDesktopRuntime({ rootDir: root, dataHome: join(root, 'crash-host-data'), profile: null })
const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
const path = 'Notes/Interrupted/note.md'
await mkdir(join(root, 'Notes/Interrupted'), { recursive: true })
let version: string | null = null
for (let index = 0; index < 4; index++) version = (await repo.saveSourceFile(path, '# Interrupted version ' + index + '\n', version)).version
const preview = await repo.previewHistoryRetention(path, { olderThanDays: 0, keepLatest: 1 })
const selected = preview.entries.slice(0, 2)
await writeFile(join(root, 'interrupted-fixture.json'), JSON.stringify({ path, selected, pid: process.pid }))
await repo.cleanHistory(preview, selected.map(row => row.key), () => {
  if (!existsSync(join(root, selected[0]!.files[0]!.path))) process.kill(process.pid, 'SIGKILL')
})
await runtime.dispose()
throw new Error('The interruption boundary was not reached.')
