import { bundleReferences, bundleResources, bundleSummary } from '../shared/document-bundle.js'
import { validateDocument, type NoteSummary } from '../shared/document.js'
import { libraryReference } from '../shared/markdown-links.js'
import { syncEqual, type planSync, type SyncEntries, type SyncEntry } from '../shared/document-sync.js'
import type { DocumentSyncFiles } from './document-sync-files.js'
import type { DocumentWebDav } from './document-sync-webdav.js'

/** Keep changing resources and native rename identities with their unresolved
 * documents. Immutable shared resources do not block unrelated saved writing.
 * This derives a plan from the original captured bytes; it stores no new state. */
export async function partitionSyncChanges(plan: ReturnType<typeof planSync>, local: SyncEntries, remote: SyncEntries,
  files: DocumentSyncFiles, web: DocumentWebDav, signal: AbortSignal) {
  const deferred = new Set<string>()
  if (!plan.conflicts.length) return { ...plan, deferred, waiting: [] as string[] }
  // Union/find retains at most one parent per file, rather than a potentially
  // quadratic graph when many notes reference the same changing resources.
  const parents = new Map<string, string>(), sizes = new Map<string, number>(), identities = new Map<string, string>()
  const copyCandidates = new Set([...plan.conflicts, ...plan.copies].map(row => row.path))
  const summaries: NoteSummary[] = [], references = new Map<string, SyncEntry>()
  const root = (path: string): string => {
    if (!parents.has(path)) { parents.set(path, path); sizes.set(path, 1); return path }
    let current = path
    while (parents.get(current) !== current) current = parents.get(current)!
    while (path !== current) { const next = parents.get(path)!; parents.set(path, current); path = next }
    return current
  }
  const connect = (a: string, b: string) => {
    a = root(a); b = root(b)
    if (a === b) return
    if (sizes.get(a)! < sizes.get(b)!) [a, b] = [b, a]
    parents.set(b, a); sizes.set(a, sizes.get(a)! + sizes.get(b)!); sizes.delete(b)
  }
  for (const entries of [local, remote]) for (const [path, entry] of Object.entries(entries)) {
    signal.throwIfAborted(); root(path)
    if (entry.kind === 'asset' || entries === remote && syncEqual(local[path], entry)) continue
    let source: string
    try { source = await files.text(entry, signal) }
    catch { signal.throwIfAborted(); await web.download(entry); source = await files.text(entry, signal) }
    const note = { path, kind: entry.kind, source }
    if (entries === remote || syncEqual(entry, remote[path])) {
      summaries.push({ ...bundleSummary(note), tags: [], excerpt: '' })
      if (copyCandidates.has(path)) references.set(path, entry)
    }
    if (entry.kind === 'document') {
      const id = validateDocument(JSON.parse(source)).id, previous = identities.get(id)
      if (previous) connect(path, previous)
      else identities.set(id, path)
    }
    for (const resource of bundleResources(note)) {
      if (!syncEqual(local[resource.path], remote[resource.path])) connect(path, resource.path)
    }
  }
  // A keep-both decision cannot publish half of a linked copy set: the original
  // copy owner needs all selected identities/paths together to rewrite links.
  const paths = new Map(summaries.map(note => [note.id, note.path]))
  for (const [path, entry] of references) {
    signal.throwIfAborted()
    if (entry.kind === 'asset') continue
    for (const link of bundleReferences({ path, kind: entry.kind, source: await files.text(entry, signal) })) {
      try {
        const reference = libraryReference({ from: path, ...link }, summaries), destination = reference && paths.get(reference.documentId)
        if (destination && copyCandidates.has(destination)) connect(path, destination)
      } catch { /* Unresolvable authored links retain the original copy behavior. */ }
    }
  }
  const conflicts = new Set(plan.conflicts.map(row => row.path)), held = new Set([...conflicts].map(root))
  for (const path of parents.keys()) if (held.has(root(path))) deferred.add(path)
  return { ...plan, deferred, waiting: [...deferred].filter(path => !conflicts.has(path)).sort(),
    push: plan.push.filter(row => !deferred.has(row.path)), pull: plan.pull.filter(row => !deferred.has(row.path)),
    copies: plan.copies.filter(row => !deferred.has(row.path)), equal: plan.equal.filter(path => !deferred.has(path)) }
}
