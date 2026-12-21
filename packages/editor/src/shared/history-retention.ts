export interface HistoryRetentionOptions { olderThanDays: number; keepLatest: number }
export interface HistoryRetentionFile { path: string; version: string; bytes: number; digest: string }
export interface HistoryRetentionEntry {
  key: string; title: string; capturedAt: string; files: HistoryRetentionFile[];
}
export interface HistoryRetentionPreview {
  path: string; namespace: string; options: HistoryRetentionOptions;
  entries: HistoryRetentionEntry[]; protected: number; remaining: number;
}
export interface HistoryRetentionResult { deleted: string[]; bytes: number; pending?: string; error?: string }
export interface PendingHistoryCleanup {
  key: string; path: string; namespace: string; createdAt: string;
  entries: HistoryRetentionEntry[];
}
export interface HistoryRetentionList { entries: PendingHistoryCleanup[]; errors: string[] }
export interface HistoryRetentionRecord {
  key: string; title: string; capturedAt: string; files: { path: string; version: string }[];
  sourcePaths?: string[];
}
export interface RetainedHistory {
  namespace: string; kind: 'native' | 'markdown'; title: string; versions: number;
  latest?: string; sourcePaths: string[];
}
export interface RetainedHistoryList {
  entries: RetainedHistory[]; errors: { path: string; message: string }[]; total: number;
}

export function historyRetentionOptions(value: HistoryRetentionOptions) {
  if (!value || !Number.isSafeInteger(value.olderThanDays) || value.olderThanDays < 0 || value.olderThanDays > 36500
    || !Number.isSafeInteger(value.keepLatest) || value.keepLatest < 1 || value.keepLatest > 1000) throw new Error('Choose a valid history age and keep at least one recent version.')
  return { olderThanDays: value.olderThanDays, keepLatest: value.keepLatest }
}
export function retainedHistory(records: readonly HistoryRetentionRecord[], options: HistoryRetentionOptions, now = Date.now()) {
  historyRetentionOptions(options)
  const sorted = [...records].sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt) || a.key.localeCompare(b.key))
  const cutoff = now - options.olderThanDays * 86400000
  const eligible = sorted.filter((row, index) => index >= options.keepLatest && (options.olderThanDays === 0 || Date.parse(row.capturedAt) < cutoff))
  return { eligible, protected: sorted.length - eligible.length }
}

/** Shared by native history, Markdown history and workspace recovery settings. */
export interface HistoryCleanupAccess {
  previewHistoryRetention(path: string, options: HistoryRetentionOptions): Promise<HistoryRetentionPreview>;
  cleanHistory(preview: HistoryRetentionPreview, selected: string[]): Promise<HistoryRetentionResult>;
  pendingHistoryCleanup(): Promise<HistoryRetentionList>;
  resumeHistoryCleanup(key: string): Promise<HistoryRetentionResult>;
}
