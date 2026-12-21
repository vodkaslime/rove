import type { NativeLinkChange } from './document-link-rewrite.js'
import type { LinkEdit } from './markdown-relocation.js'

export interface LibraryMoveLocation { from: string; to: string; kind: 'markdown' | 'document'; documentId: string; title: string }
export interface LibraryMoveFile { path: string; destination: string; kind: 'markdown' | 'document'; links: number; edits?: LinkEdit[]; references?: NativeLinkChange[]; assets?: { before: string; after: string }[] }
export interface LibraryFolderMove {
  from: string; to: string; bytes: number; libraryFolders: string[];
  entries: { path: string; destination: string; kind: 'file' | 'directory'; bytes: number }[];
}
export interface LibraryAttachmentMove { from: string; to: string; bytes: number }
export interface ExternalMarkdownMove { from: string; to: string; rebase: boolean; folder?: { entries: { from: string; to: string; kind: 'file' | 'directory' }[]; bytes: number } }
export interface LibraryMovePreview { key: string; locations: LibraryMoveLocation[]; files: LibraryMoveFile[]; unresolved: string[]; folder?: LibraryFolderMove; attachment?: LibraryAttachmentMove; external?: ExternalMarkdownMove }
export interface LibraryMoveRecovery extends LibraryMovePreview { createdAt: string; state: 'pending' | 'complete'; error?: string }
export interface LibraryMoveResult { key: string; complete: boolean; moved: LibraryMoveLocation[]; relocatedFiles?: { from: string; to: string }[]; error?: string }
