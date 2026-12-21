export type SourceHistoryReason = 'save' | 'before-save' | 'draft' | 'move'
export interface SourceHistoryEntry {
  key: string; version: string; path: string; capturedAt: string;
  reason: SourceHistoryReason; bytes: number; excerpt: string;
}
export interface SourceHistoryRevision extends SourceHistoryEntry { text: string; originalText: string; unresolved: string[] }
export interface SourceHistoryList { entries: SourceHistoryEntry[]; errors: string[]; total: number }
export interface SourceHistoryContext { documentId: string; revision: number; path: string; version: string; text: string }
