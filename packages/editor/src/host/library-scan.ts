import type { FileSystem, FsDirEntry, FsTarget } from '@deepseek-ai/dsh-fs'

export type LibraryListing = (target: FsTarget) => Promise<FsDirEntry[]>
/** One discovery request can inspect native notes, Markdown and folder names
 * together. Share that request's original directory listing, never file contents
 * or a timed cache. The next request (or invalidated rescan) starts fresh. */
export function libraryListing(fs: FileSystem): LibraryListing {
  const directories = new Map<string, Promise<FsDirEntry[]>>()
  return target => {
    let listing = directories.get(target.targetKey)
    if (!listing) { listing = fs.listDir(target); directories.set(target.targetKey, listing) }
    return listing
  }
}

export const libraryScanConcurrency = 8
type PreparedEntry<T> = { entry: FsDirEntry; ok: true; value?: T } | { entry: FsDirEntry; ok: false; error: unknown }

/** Overlap bounded file checks while preserving provider order. Directories are
 * barriers: the caller finishes its ordinary recursive walk before another batch
 * starts, so recursion cannot multiply the number of concurrent file operations.
 * Consumers still own limits, errors, identities and authoritative file checks. */
export async function* prepareLibraryEntries<T>(entries: FsDirEntry[], prepare: (entry: FsDirEntry) => Promise<T | undefined>): AsyncGenerator<PreparedEntry<T>> {
  let offset = 0
  while (offset < entries.length) {
    const entry = entries[offset]!
    if (entry.type === 'directory') { offset++; yield { entry, ok: true }; continue }
    const batch: FsDirEntry[] = []
    while (offset < entries.length && batch.length < libraryScanConcurrency && entries[offset]!.type !== 'directory') batch.push(entries[offset++]!)
    const prepared = await Promise.all(batch.map(async (entry): Promise<PreparedEntry<T>> => {
      try { return { entry, ok: true, value: await prepare(entry) } }
      catch (error) { return { entry, ok: false, error } }
    }))
    for (const row of prepared) yield row
  }
}
