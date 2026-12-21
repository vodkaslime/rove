export interface RetentionSettings {
  historyEnabled: boolean; historyDays: number; keepLatest: number; historyAllLocations: boolean;
  trashEnabled: boolean; trashDays: number;
  restoredEnabled: boolean; restoredDays: number;
}
export interface RetentionConfiguration { value: RetentionSettings; revision: number; writable: boolean }
export interface RetentionStatus {
  phase: 'disabled' | 'waiting' | 'running' | 'ready' | 'attention';
  completedAt?: string; nextRunAt?: string; historyVersions: number; trashEntries: number;
  bytes: number; protectedTrash: number; more?: boolean; error?: string;
  restoredEntries?: number; protectedRestored?: number;
}
export const defaultRetention: RetentionSettings = { historyEnabled: false, historyDays: 90, keepLatest: 20, historyAllLocations: false, trashEnabled: false, trashDays: 30, restoredEnabled: false, restoredDays: 30 }
export function validateRetentionSettings(value: RetentionSettings) {
  if (!value || typeof value.historyEnabled !== 'boolean' || typeof value.trashEnabled !== 'boolean'
    || typeof value.historyAllLocations !== 'boolean'
    || !Number.isSafeInteger(value.historyDays) || value.historyDays < 1 || value.historyDays > 36500
    || !Number.isSafeInteger(value.trashDays) || value.trashDays < 1 || value.trashDays > 36500
    || typeof value.restoredEnabled !== 'boolean' || !Number.isSafeInteger(value.restoredDays) || value.restoredDays < 1 || value.restoredDays > 36500
    || !Number.isSafeInteger(value.keepLatest) || value.keepLatest < 1 || value.keepLatest > 1000)
    throw new Error('Choose a retention age of at least one day and keep at least one recent version.')
}
