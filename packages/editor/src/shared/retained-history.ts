import type { NoteDocument } from './document.js'

export interface RetainedVersion { key: string; title: string; capturedAt: string }
export interface RetainedVersions { entries: RetainedVersion[]; total: number }
export interface RetainedVersionRequest { namespace: string; key: string; destination: string }
export type RetainedVersionPreview = RetainedVersionRequest & RetainedVersion & {
  version: string; originalText: string; unresolved: string[];
} & ({ kind: 'native'; document: NoteDocument } | { kind: 'markdown'; text: string });
export interface RetainedVersionRestore extends RetainedVersionRequest { version: string }
export interface RetainedVersionResult { kind: 'native' | 'markdown'; path: string; version: string }
