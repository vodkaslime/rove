import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DocumentRepository } from '../../packages/editor/src/host/documents.js'

export async function prepareRestoredCopies(repo: DocumentRepository, root: string) {
  const old = new Date(Date.now() - 90 * 86400000).toISOString()
  await mkdir(join(root, 'Notes/assets'), { recursive: true })
  await writeFile(join(root, 'Notes/assets/keep.txt'), 'Attachment remains after restoration cleanup\n')
  const copies: Record<string, { key: string; path: string; restoredPath: string; base: string; source: string }> = {}
  for (const name of ['clean', 'captured-change', 'stage-change', 'legacy', 'recent']) {
    const path = 'Notes/' + name + '.md', restoredPath = 'Notes/restored/' + name + '.md'
    const source = '\ufeff# ' + name + '\r\n\n[Attachment](assets/keep.txt)\n'
    await repo.saveSourceFile(path, source, null)
    await repo.trashSelection(await repo.previewTrashSelection([path]))
    const entry = (await repo.trash()).entries.find(row => row.originalPath === path)!
    const base = '.rove/documents/markdown-trash/' + entry.key
    await repo.restoreMarkdownTrash(entry.key, entry.version, restoredPath)
    const manifest = JSON.parse(await readFile(join(root, base, 'entry.json'), 'utf8'))
    manifest.deletedAt = old
    if (name === 'legacy') delete manifest.restore.completedAt
    else if (name !== 'recent') manifest.restore.completedAt = old
    await writeFile(join(root, base, 'entry.json'), JSON.stringify(manifest) + '\n')
    if (name === 'captured-change') await writeFile(join(root, base, 'captured.md'), '# Later captured writing\n')
    if (name === 'stage-change') await writeFile(join(root, restoredPath), '# Later writing through the restored hard link\n')
    copies[name] = { key: entry.key, path, restoredPath, base, source }
  }
  return copies
}
