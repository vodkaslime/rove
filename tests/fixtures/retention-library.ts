import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DocumentRepository } from '../../packages/editor/src/host/documents.js'

export async function prepareRetentionLibrary(repo: DocumentRepository, root: string) {
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const put = async (path: string, value: string) => { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), value) }
  const aged = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
  let native = await repo.create('Daily writing')
  for (let index = 0; index < 4; index++) native = await repo.save(native.path, { ...native.document, title: 'Daily writing ' + index }, native.version)
  const markdown = 'Notes/writing.md'; let version: string | null = null
  for (let index = 0; index < 4; index++) version = (await repo.saveSourceFile(markdown, '# Daily source ' + index + '\n', version)).version
  const namespaces = ['.rove/documents/history/' + native.document.id, '.rove/documents/file-history/' + createHash('sha256').update(markdown).digest('hex')]
  const histories: string[][] = []
  for (const [index, namespace] of namespaces.entries()) {
    const paths = (await readdir(join(root, namespace))).filter(name => /^[a-f\d]{64}\.json$/.test(name)).map(name => namespace + '/' + name)
    for (const [offset, path] of paths.entries()) {
      const value = JSON.parse(await read(path)); value[index === 0 ? 'updatedAt' : 'capturedAt'] = aged(90 + offset)
      await put(path, JSON.stringify(value) + '\n')
    }
    histories.push(paths)
  }
  const trash: Record<string, string> = {}
  for (const name of ['old-native', 'legacy-native', 'changed-native', 'recent-native']) {
    const note = await repo.create(name); await repo.trashDocument(note.path, note.version)
    const entry = (await repo.trash()).entries.find(row => row.documentId === note.document.id)!
    trash[name] = '.rove/documents/trash/' + entry.key
  }
  for (const name of ['old-markdown', 'changed-markdown']) {
    const path = 'Notes/' + name + '.md'; await put(path, '\ufeff# ' + name + '\r\n\nExact writing.\n')
    await repo.trashSelection(await repo.previewTrashSelection([path]))
    trash[name] = '.rove/documents/markdown-trash/' + (await repo.trash()).entries.find(row => row.originalPath === path)!.key
  }
  for (const [name, path] of Object.entries(trash)) {
    const value = JSON.parse(await read(path + '/entry.json'))
    if (name !== 'recent-native') value.deletedAt = aged(90)
    if (name === 'legacy-native') delete value.originalDigest
    await put(path + '/entry.json', JSON.stringify(value))
  }
  const changed = JSON.parse(await read(trash['changed-native'] + '/document.rove.json')); changed.title = 'New writing after deletion'
  await put(trash['changed-native'] + '/document.rove.json', JSON.stringify(changed))
  await put(trash['changed-markdown'] + '/captured.md', '# New writing after deletion\n')
  await put('Notes/assets/keep.txt', 'Keep attachment bytes')
  return { native, markdown, histories, trash, namespaces }
}
