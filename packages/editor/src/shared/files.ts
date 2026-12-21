export interface DocumentTrashEntry {
  kind?: 'document' | 'markdown';
  capturedChanged?: boolean;
  key: string; title: string; originalPath: string; deletedAt: string;
  version: string; documentId: string; interrupted: boolean;
  completedPath?: string;
  restoredPath?: string; restoredAt?: string; restoredChanged?: boolean;
}
export interface DocumentFolders { folders: string[]; errors: string[] }
export interface DocumentTrash { entries: DocumentTrashEntry[]; errors: string[] }
export interface TrashSelectionFile { path: string; version: string; documentId: string; title: string; kind: 'document' | 'markdown' }
export interface TrashSelectionResult { removed: { path: string; documentId: string }[]; errors: { path: string; message: string }[] }

/** Portable relative paths, shared by the editor forms and Host validation. */
export function notePath(path: string, folder = false): string {
  const invalid = 'Choose a valid location inside this workspace.'
  if (typeof path !== 'string' || path.length > 2000 || path !== path.trim()) throw new Error(invalid)
  const parts = path.split('/')
  if (parts.length > 64 || parts[0]?.toLowerCase() === '.rove' || (!folder && (parts.length < 2 || !path.endsWith('.rove.json')))
    || parts.some(part => !part || part === '.' || part === '..' || part.length > 180 || /[\\\x00-\x1f<>:"|?*]/.test(part) || /[. ]$/.test(part)
      || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))
    || parts[0] === 'Notes' && parts[1]?.toLowerCase() === 'assets'
    || /(?:^|\/)assets\/[a-f0-9]{64}(?:\/|$)/.test(path)) throw new Error(invalid)
  return path
}

export function isNotePath(path: unknown, folder = false): path is string {
  try { notePath(path as string, folder); return true } catch { return false }
}

/** The first root owns new content; discovery may include other existing roots. */
export function libraryFolders(value: unknown = ['Notes']): string[] {
  if (!Array.isArray(value) || !value.length || value.length > 16) throw new Error('Choose 1–16 unique document library folders.')
  const folders = value.map(path => notePath(path, true))
  if (folders.some(path => path.split('/').some(part => part.toLowerCase() === 'assets'))) throw new Error('Choose a valid location inside this workspace.')
  if (new Set(folders.map(path => path.toLowerCase())).size !== folders.length) throw new Error('Choose 1–16 unique document library folders.')
  return folders
}

export const insideLibrary = (path: string, folders: readonly string[]) => folders.some(folder => path === folder || path.startsWith(folder + '/'))
