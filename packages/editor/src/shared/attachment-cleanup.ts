export interface AttachmentCleanupFile { path: string; name: string; mediaType: string; version: string; digest: string; bytes: number }
export interface AttachmentCleanupPreview { files: AttachmentCleanupFile[]; folders: string[]; remaining: number }
export interface AttachmentTrashEntry {
  key: string; path: string; name: string; mediaType: string; createdAt: string;
  reviewed?: { bytes: number; version: string }; captured?: { bytes: number; version: string }; restored: boolean; deleting?: boolean;
}
export interface AttachmentTrashList { entries: AttachmentTrashEntry[]; errors: { path: string; message: string }[] }
export interface AttachmentCleanupResult { moved: string[]; error?: string }
export interface AttachmentTrashCopy { leaf: 'reviewed' | 'captured' | 'restored-reviewed'; bytes: number; version: string; digest: string }
export interface AttachmentTrashDeletion { key: string; path: string; name: string; createdAt: string; version: string; copies: AttachmentTrashCopy[] }
export interface AttachmentTrashPreview { entries: AttachmentTrashDeletion[]; protected: number; remaining: number }
export interface AttachmentTrashDeleted { deleted: string[]; bytes: number; error?: string }
export interface AttachmentCleanupActions {
  preview(signal: AbortSignal): Promise<AttachmentCleanupPreview>;
  apply(files: AttachmentCleanupFile[], signal: AbortSignal): Promise<AttachmentCleanupResult>;
  previewTrash(olderThanDays: number, signal: AbortSignal): Promise<AttachmentTrashPreview>;
  deleteTrash(entries: AttachmentTrashDeletion[], signal: AbortSignal): Promise<AttachmentTrashDeleted>;
}
export function trashAttachmentUrl(entry: AttachmentTrashEntry, variant: 'reviewed' | 'captured') { return 'rove-trash-asset:' + entry.key + '/' + variant + '#' + encodeURIComponent(entry.mediaType) }
export function trashAttachment(url: string) {
  if (!url.startsWith('rove-trash-asset:')) return
  const [path, type] = url.slice('rove-trash-asset:'.length).split('#')
  if (!path || !/^[a-f0-9-]{36}\/(reviewed|captured)$/.test(path)) throw new Error('Invalid attachment Trash record.')
  return { path, name: path.split('/')[1]!, mediaType: decodeURIComponent(type || 'application/octet-stream') }
}
