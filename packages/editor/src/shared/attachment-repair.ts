export interface AttachmentInspection {
  path: string; status: 'missing' | 'verified' | 'corrupt'; version?: string; bytes?: number; digest?: string
}
export interface PreservedAttachment {
  key: string; originalPath: string; name: string; mediaType: string; createdAt: string;
  preserved?: { bytes: number; version: string }; resumable: boolean
}
export interface AttachmentRepairList { entries: PreservedAttachment[]; errors: { path: string; message: string }[] }
export function preservedAttachmentUrl(entry: PreservedAttachment) { return 'rove-preserved:' + entry.key + '#' + encodeURIComponent(entry.mediaType) }
export function preservedAttachment(url: string) {
  if (!url.startsWith('rove-preserved:')) return
  const [key, type] = url.slice(15).split('#')
  if (!key || !/^[a-f0-9-]{36}$/.test(key)) throw new Error('Invalid attachment repair record.')
  return { path: key, name: 'original', mediaType: decodeURIComponent(type || 'application/octet-stream') }
}
