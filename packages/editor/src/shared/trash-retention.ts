export interface TrashRetentionFile { path: string; version: string; bytes: number; digest: string }
export type TrashRetentionScope = 'trash' | 'restored'
export type RetainedTrashVariant = 'original' | 'captured' | 'restored'
export interface TrashRetentionEntry {
  kind: 'document' | 'markdown'; key: string; title: string; originalPath: string; deletedAt: string;
  files: TrashRetentionFile[]; capturedChanged?: boolean;
  restoredPath?: string; restoredAt?: string; restoredChanged?: boolean;
}
export interface TrashRetentionPreview { olderThanDays: number; scope?: TrashRetentionScope; entries: TrashRetentionEntry[]; remaining: number; protected: number; requiresReview?: number }
export interface PendingTrashCleanup { key: string; createdAt: string; entries: TrashRetentionEntry[] }
export interface TrashCleanupList { entries: PendingTrashCleanup[]; errors: string[] }
export interface TrashRetentionResult { deleted: string[]; bytes: number; pending?: string; error?: string }
export interface TrashCleanupAccess {
  previewTrashRetention(olderThanDays: number, scope?: TrashRetentionScope): Promise<TrashRetentionPreview>;
  cleanTrash(preview: TrashRetentionPreview, selected: string[]): Promise<TrashRetentionResult>;
  pendingTrashCleanup(): Promise<TrashCleanupList>;
  resumeTrashCleanup(key: string): Promise<TrashRetentionResult>;
  retainedTrashFile(key: string, variant: RetainedTrashVariant, version: string): Promise<Blob>;
}
export const trashRetentionId = (entry: Pick<TrashRetentionEntry, 'kind' | 'key'>) => entry.kind + ':' + entry.key
