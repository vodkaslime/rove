import { insideLibrary, libraryFolders } from './files.js'
import { portablePath } from './document-portability.js'

export const SYNC_MAX_FILES = 20000
export const SYNC_MAX_BYTES = 256 * 1024 * 1024
export const SYNC_MANIFEST_BYTES = 8 * 1024 * 1024
export const syncInvalid = 'The synchronization record is invalid. Your local files are retained.'
export const syncChanged = 'The synchronization versions changed. Refresh before choosing a version.'
export interface SyncEntry { hash: string; bytes: number; kind: 'document' | 'markdown' | 'asset' }
export type SyncEntries = Record<string, SyncEntry>
export interface SyncManifest { format: 'rove-document-sync'; version: 1; libraryId: string; folders: string[]; files: SyncEntries }
export interface SyncConflict { path: string; local?: SyncEntry; remote?: SyncEntry; base?: SyncEntry }
export interface SyncResolution extends SyncConflict { choice: 'local' | 'remote' | 'both'; reviewId?: string }
export interface SyncReviewResource { path: string; entry?: SyncEntry; error?: string }
export interface SyncReviewSide { entry: SyncEntry; source?: string; resources: SyncReviewResource[] }
export interface SyncReview { id: string; path: string; conflict: SyncConflict; local?: SyncReviewSide; remote?: SyncReviewSide }
export interface SyncCopy { originalPath: string; path: string }
export interface SyncOriginal { key: string; path: string; createdAt: string; original: SyncEntry; replacement: SyncEntry; captured: boolean; preserved?: { version: string; bytes: number } }
export interface SyncSettings { enabled: boolean; endpoint: string; username: string; password: string; intervalSeconds: number }
export interface SyncConfiguration { value: Omit<SyncSettings, 'password'>; hasPassword: boolean; revision: number; writable: boolean }
export interface SyncStatus { phase: 'paused' | 'ready' | 'syncing' | 'error' | 'conflicts'; completedAt?: string; exchangedAt?: string; error?: string; conflicts: SyncConflict[]; waiting?: string[]; uploaded: number; downloaded: number; copies?: SyncCopy[] }
export interface SyncChange { path: string; entry?: SyncEntry }
export const syncEqual = (a?: SyncEntry, b?: SyncEntry) => a?.hash === b?.hash && a?.bytes === b?.bytes && a?.kind === b?.kind

export function syncPath(path: string, folders: readonly string[]) {
  if (!portablePath(path) || path.length > 2000 || !insideLibrary(path, folders) || folders.includes(path)
    || path.split('/').some(part => part.length > 180 || /[. ]$/.test(part)
      || /[<>:"|?*]/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) throw new Error(syncInvalid)
  return path
}

export function validateSyncEntries(value: unknown, folders: readonly string[]): SyncEntries {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > SYNC_MAX_FILES) throw new Error(syncInvalid)
  let total = 0
  const names = new Set<string>()
  for (const [path, entry] of Object.entries(value)) {
    syncPath(path, folders)
    if (names.has(path.toLowerCase())) throw new Error(syncInvalid)
    names.add(path.toLowerCase())
    if (!entry || Object.keys(entry).some(key => !['hash', 'bytes', 'kind'].includes(key))
      || !/^[a-f0-9]{64}$/.test(entry.hash) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || entry.bytes > SYNC_MAX_BYTES
      || !['document', 'markdown', 'asset'].includes(entry.kind)
      || entry.kind === 'document' && !path.endsWith('.rove.json')
      || entry.kind === 'markdown' && !/\.(md|markdown)$/i.test(path)) throw new Error(syncInvalid)
    if ((total += entry.bytes) > 16 * 1024 * 1024 * 1024) throw new Error('The synchronized library exceeds 16 GiB.')
  }
  for (const path of names) {
    const parts = path.split('/')
    for (let index = 1; index < parts.length; index++) if (names.has(parts.slice(0, index).join('/'))) throw new Error(syncInvalid)
  }
  return value as SyncEntries
}

export function validateSyncManifest(value: unknown): SyncManifest {
  const record = value as SyncManifest
  if (!record || record.format !== 'rove-document-sync' || record.version !== 1 || typeof record.libraryId !== 'string'
    || !/^[a-f0-9-]{36}$/.test(record.libraryId)) throw new Error(syncInvalid)
  const folders = libraryFolders(record.folders).sort()
  validateSyncEntries(record.files, folders)
  return { format: 'rove-document-sync', version: 1, libraryId: record.libraryId, folders, files: record.files }
}

/** Content identities, rather than timestamps, determine which side changed. */
export function planSync(base: SyncEntries, local: SyncEntries, remote: SyncEntries, resolutions: SyncResolution[] = []) {
  const push: SyncChange[] = [], pull: SyncChange[] = [], equal: string[] = [], conflicts: SyncConflict[] = [], copies: SyncConflict[] = []
  const choices = new Map(resolutions.map(row => [row.path, row]))
  for (const path of [...new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)])].sort()) {
    const previous = base[path], here = local[path], there = remote[path]
    if (syncEqual(here, there)) { equal.push(path); continue }
    if (syncEqual(here, previous)) { pull.push({ path, entry: there }); continue }
    if (syncEqual(there, previous)) { push.push({ path, entry: here }); continue }
    const choice = choices.get(path)
    if (choice && syncEqual(choice.base, previous) && syncEqual(choice.local, here) && syncEqual(choice.remote, there)) {
      if (choice.choice === 'local') push.push({ path, entry: here })
      else if (choice.choice === 'remote') pull.push({ path, entry: there })
      else if (choice.choice === 'both' && here && there) { push.push({ path, entry: here }); copies.push({ path, base: previous, local: here, remote: there }) }
      else throw new Error(syncChanged)
    } else conflicts.push({ path, base: previous, local: here, remote: there })
  }
  return { push, pull, equal, conflicts, copies }
}

export function syncCopyPath(path: string, index: number, kind: 'conflict' | 'restored') {
  const slash = path.lastIndexOf('/'), name = path.slice(slash + 1)
  const extension = name.endsWith('.rove.json') ? '.rove.json' : name.includes('.') ? name.slice(name.lastIndexOf('.')) : ''
  const suffix = ` (${kind} ${index})${extension}`
  return path.slice(0, slash + 1) + name.slice(0, name.length - extension.length).slice(0, Math.max(1, 180 - suffix.length)) + suffix
}

export function syncEndpoint(value: string) {
  try {
    if (typeof value !== 'string' || value.length > 2000) throw new Error()
    const url = new URL(value)
    if (url.username || url.password || url.search || url.hash || (url.protocol !== 'https:'
      && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) throw new Error()
    url.pathname = url.pathname.replace(/\/+$/, '') + '/'
    return url.href
  } catch { throw new Error('Enter an HTTPS WebDAV folder URL. HTTP is available only on loopback.') }
}
