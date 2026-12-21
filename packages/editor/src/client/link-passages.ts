import { documentText, type DocumentBlock, type NoteRecord, type NoteSummary } from '../shared/document.js'
import { libraryFilePath, markdownSummary } from '../shared/markdown-library.js'
import { markdownAnchors } from '../shared/markdown-links.js'

export interface LinkPassage { id: string; label: string; kind: 'heading' | 'block'; index: number }
export interface LinkPassageSource { note: NoteSummary; source: string; version: string; passages: LinkPassage[] }
export interface LinkPassageReader {
  markdown(path: string): Promise<{ text: string; version: string }>;
  native(id: string): Promise<NoteRecord>;
}
const changed = 'The source document changed. Choose the passage again.'

/** Enumerate only identities understood by the original navigation owners.
 * The chooser must not create anchors or derive a second slug dialect. */
export async function readLinkPassages(note: NoteSummary, read: LinkPassageReader): Promise<LinkPassageSource> {
  const path = libraryFilePath(note.id), passages: LinkPassage[] = [], seen = new Set<string>()
  const add = (id: string, label: string, kind: LinkPassage['kind'], index: number) => {
    if (!id || id.length > 200 || /[\x00-\x1f]/.test(id) || seen.has(id)) return
    seen.add(id); passages.push({ id, label: label.replace(/\s+/g, ' ').trim().slice(0, 240), kind, index })
  }
  if (path) {
    const record = await read.markdown(path)
    for (const [index, anchor] of markdownAnchors(record.text).entries()) {
      const text = record.text.slice(anchor.from, anchor.markerFrom ?? anchor.to)
      add(anchor.anchor, anchor.title ?? markdownSummary(path, text).excerpt, anchor.title === undefined ? 'block' : 'heading', index)
    }
    return { note: markdownSummary(path, record.text), source: record.text, version: record.version, passages }
  }
  const record = await read.native(note.id)
  if (record.document.id !== note.id) throw new Error(changed)
  let index = 0
  const visit = (blocks: DocumentBlock[]) => { for (const block of blocks) {
    add(block.id, documentText([{ ...block, children: [] }]) || block.type, block.type === 'heading' ? 'heading' : 'block', index++)
    if (block.children) visit(block.children)
  } }
  visit(record.document.blocks)
  return { note: { ...note, path: record.path, title: record.document.title }, source: JSON.stringify(record.document), version: record.version, passages }
}

/** A live buffer can change without a new saved-file version. Compare both. */
export function currentLinkPassage(captured: LinkPassageSource, latest: LinkPassageSource, id: string): LinkPassage {
  if (captured.note.id !== latest.note.id || captured.note.path !== latest.note.path || captured.version !== latest.version || captured.source !== latest.source)
    throw new Error(changed)
  const passage = latest.passages.find(row => row.id === id)
  if (!passage) throw new Error('The linked passage no longer exists.')
  return passage
}
