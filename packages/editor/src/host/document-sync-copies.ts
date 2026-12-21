import { randomUUID } from 'node:crypto'
import { bundleSummary, type BundleNote } from '../shared/document-bundle.js'
import { documentLink, parseDocumentLink } from '../shared/document-links.js'
import { rewriteNativeReferences } from '../shared/document-link-rewrite.js'
import { validateDocument } from '../shared/document.js'
import { rewriteFolderNative, rewriteLibraryMarkdown, rewriteMarkdownDestinations } from '../shared/markdown-relocation.js'
import type { SyncConflict, SyncEntries, SyncEntry } from '../shared/document-sync.js'
import type { DocumentSyncFiles } from './document-sync-files.js'
import type { DocumentWebDav } from './document-sync-webdav.js'

/** Conflict copies use the existing authored-link/resource relocation rules.
 * Originals keep their local identities; remote native copies receive new IDs. */
export async function prepareSyncCopies(conflicts: readonly SyncConflict[], local: SyncEntries, remote: SyncEntries,
  files: DocumentSyncFiles, web: DocumentWebDav, signal: AbortSignal) {
  const result: { originalPath: string; path: string; entry: SyncEntry }[] = []
  if (!conflicts.length) return result
  const occupied = new Set([...Object.keys(local), ...Object.keys(remote)].map(path => path.toLowerCase()))
  const locations = new Map<string, string>()
  for (const conflict of conflicts) {
    const path = await files.copyPath(conflict.path, occupied, 'conflict')
    occupied.add(path.toLowerCase()); locations.set(conflict.path, path)
  }
  const notes: BundleNote[] = [], identities = new Map<string, string>()
  for (const [path, entry] of Object.entries(remote)) {
    signal.throwIfAborted()
    if (entry.kind === 'asset') continue
    await web.download(entry)
    const source = await files.text(entry, signal)
    notes.push({ path, kind: entry.kind, source })
    if (entry.kind === 'document' && locations.has(path)) identities.set(validateDocument(JSON.parse(source)).id, randomUUID())
  }
  const summaries = notes.map(bundleSummary)
  const reference = (href: string) => {
    const target = parseDocumentLink(href), id = target && identities.get(target.documentId)
    return target && id ? documentLink({ ...target, documentId: id }) : undefined
  }
  for (const conflict of conflicts) {
    signal.throwIfAborted()
    const path = locations.get(conflict.path)!, original = conflict.remote!
    let entry = original
    await web.download(original)
    if (original.kind !== 'asset') {
      const note = notes.find(note => note.path === conflict.path)!
      let source: string
      if (original.kind === 'markdown') {
        source = rewriteLibraryMarkdown(note.path, note.source, locations, summaries).text
        source = rewriteMarkdownDestinations(source, reference).text
      } else {
        const document = rewriteNativeReferences(rewriteFolderNative(validateDocument(JSON.parse(note.source)), locations).document, reference).document
        document.id = identities.get(document.id)!
        document.title = (document.title.slice(0, 450) + ' (' + path.slice(path.lastIndexOf('/') + 1).match(/conflict \d+/)![0] + ')')
        source = JSON.stringify(validateDocument(document)) + '\n'
      }
      entry = await files.storeText(source, original.kind, signal)
    }
    result.push({ originalPath: conflict.path, path, entry })
  }
  return result
}
