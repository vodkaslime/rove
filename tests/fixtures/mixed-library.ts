import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import type { NoteDocument } from '../../packages/editor/src/shared/document.js'

/** Deterministic ordinary-file corpus, shared by Host and real desktop measures. */
export async function createMixedLibrary(root: string, count: number) {
  if (!Number.isInteger(count) || count < 100 || count > 10000 || count % 2) throw new Error('Choose an even corpus size from 100 to 10000.')
  const date = '2026-12-15T00:00:00.000Z', paths: string[] = [], sources = new Map<string, string>()
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#4c9dbe"/></svg>'
  const asset = 'Notes/assets/' + createHash('sha256').update(picture).digest('hex') + '/corpus.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), picture)
  const prose = 'Local documents retain their exact source while readers find useful information. 本地内容保持完整。 '
  for (let index = 0; index < count; index++) {
    const number = String(index).padStart(5, '0'), title = 'Field note ' + number
    const folder = 'Notes/Section-' + String(Math.floor(index / 100)).padStart(2, '0'), native = index % 2 === 0
    const path = folder + '/note-' + number + (native ? '.rove.json' : '.md')
    const body = prose.repeat(8) + '\n' + (index % 97 === 0 ? 'needle-observation 星云记录 ' : '') + 'Unique passage ' + number + '.'
    const tag = index % 3 ? 'writing' : 'research', stage = index % 5 ? 'draft' : 'review'
    let source: string
    if (native) {
      const document: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: '00000000-0000-4000-8000-' + String(index).padStart(12, '0'), title, createdAt: date, updatedAt: date,
        tags: [tag], properties: { stage }, blocks: [
          { id: 'intro-' + index, type: 'paragraph', content: [{ type: 'text', text: body, styles: {} }] },
          { id: 'end-' + index, type: 'paragraph', content: [{ type: 'text', text: 'A short editable ending.', styles: {} }] },
        ] }
      if (index % 20 === 0) document.blocks.push({ id: 'image-' + index, type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'corpus.svg', alt: 'Local corpus image' } })
      source = JSON.stringify(document)
    } else source = '---\ntags: [' + tag + ']\nstage: ' + stage + '\n---\n# ' + title + '\n\n' + body + '\n\nA short editable ending.\n' + (index % 20 === 1 ? '\n![Local corpus image](../' + asset.slice('Notes/'.length) + ')\n' : '')
    paths.push(path); sources.set(path, source)
  }
  for (const folder of new Set(paths.map(path => dirname(join(root, path))))) await mkdir(folder, { recursive: true })
  for (let from = 0; from < paths.length; from += 32) await Promise.all(paths.slice(from, from + 32).map(path => writeFile(join(root, path), sources.get(path)!)))
  return { paths, sources, native: count / 2, markdown: count / 2, matches: Math.floor((count - 1) / 97) + 1,
    sourceBytes: [...sources.values()].reduce((sum, source) => sum + Buffer.byteLength(source), 0) }
}
