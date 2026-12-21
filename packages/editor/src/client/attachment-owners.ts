import { validateMarkdownCommentDraft } from '../shared/markdown-comments.js'
import { attachmentReferences, attachmentBlockReferences, type AttachmentReferences, type AttachmentUse } from '../shared/attachment-library.js'
import { validateCommentDraft } from '../shared/document-comment-drafts.js'
import { pendingAttachments } from '../shared/document-attachments.js'
import { validateDocument, type NoteRecord } from '../shared/document.js'
import { markdownFile } from '../shared/markdown-library.js'
import { markdownAttachmentReferences, markdownAttachmentUse } from '../shared/markdown-resources.js'
import { parseDocumentSource } from '../shared/document-source.js'
import type { DocumentRecovery } from './documents.js'
import type { Draft } from './controller.js'

export const emptyAttachmentReferences = (): AttachmentReferences => ({ references: [], errors: [] })
export function collectNativeAttachments(result: AttachmentReferences, record: NoteRecord, source: AttachmentUse['source']) {
  try {
    const document = validateDocument(record.document)
    if (typeof record.path !== 'string') throw new Error('Invalid document path.')
    for (const reference of attachmentReferences(document)) result.references.push({ reference, use: {
      path: record.path, documentId: document.id, title: document.title, source, blockIds: reference.blockIds,
    } })
  } catch { result.errors.push({ path: record?.path ?? '', message: 'Some editing-session attachments could not be inspected.' }) }
}
export function collectSourceAttachments(result: AttachmentReferences, path: string, text: string, source: AttachmentUse['source']) {
  if (!markdownFile(path)) return
  for (const reference of markdownAttachmentReferences(path, text)) result.references.push({ reference, use: markdownAttachmentUse(path, path.split('/').at(-1)!, reference, source) })
}
export function nativeRecoveryAttachments(recovery: DocumentRecovery | undefined): AttachmentReferences {
  const result = emptyAttachmentReferences()
  if (!recovery) return result
  try {
    if (typeof recovery.dirty !== 'boolean'
      || recovery.documents !== undefined && (!Array.isArray(recovery.documents) || recovery.documents.length > 256)
      || [recovery.sources, recovery.bases, recovery.commentDrafts].some(value => value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 256))) throw new Error('Invalid document recovery.')
    if (recovery.current && recovery.dirty) collectNativeAttachments(result, recovery.current, 'draft')
    for (const record of recovery.documents ?? []) collectNativeAttachments(result, record, 'draft')
    for (const record of Object.values(recovery.bases ?? {})) collectNativeAttachments(result, record, 'session')
    for (const [id, draft] of Object.entries(recovery.sources ?? {})) {
      try {
        collectNativeAttachments(result, draft.record, 'session')
        collectNativeAttachments(result, { ...draft.record, document: parseDocumentSource(draft.text, draft.record.document) }, 'draft')
      }
      catch { result.errors.push({ path: draft?.record?.path ?? id, message: 'An unfinished document source draft could not be checked for attachments.' }) }
    }
    for (const draft of Object.values(recovery.commentDrafts ?? {})) {
      try {
        validateCommentDraft(draft)
        if (!draft.blockSuggestion) continue
        if (pendingAttachments(draft.blockSuggestion.blocks).length) result.errors.push({ path: '', message: 'Attachment imports are still pending. Finish or cancel them before reviewing storage again.' })
        for (const reference of attachmentBlockReferences([...draft.blockSuggestion.before, ...draft.blockSuggestion.blocks])) result.references.push({ reference,
          use: { path: '', documentId: draft.documentId, title: '', source: 'draft', blockIds: reference.blockIds } })
      } catch { result.errors.push({ path: '', message: 'Some editing-session attachments could not be inspected.' }) }
    }
  } catch { result.errors.push({ path: '', message: 'Saved editor drafts could not be inspected.' }) }
  return result
}
export function sourceRecoveryAttachments(draft: Draft): AttachmentReferences {
  const result = emptyAttachmentReferences()
  try {
    if (draft.others !== undefined && (!Array.isArray(draft.others) || draft.others.length > 256)) throw new Error('Invalid source drafts.')
    for (const row of [draft, ...draft.others ?? []]) {
      if (typeof row.path !== 'string' || typeof row.text !== 'string' || typeof row.base !== 'string') throw new Error('Invalid source draft.')
      collectSourceAttachments(result, row.path, row.text, 'draft')
      collectSourceAttachments(result, row.path, row.base, 'session')
      for (const draft of Object.values(row.commentDrafts ?? {})) {
        validateMarkdownCommentDraft(draft)
        if (draft.replacement !== undefined) collectSourceAttachments(result, row.path, draft.replacement, 'draft')
        if (draft.passage) collectSourceAttachments(result, row.path, draft.passage.text, 'draft')
        if (draft.attachments?.length) result.errors.push({ path: row.path, message: 'Attachment imports are still pending. Finish or cancel them before reviewing storage again.' })
      }
      if (row.attachments?.length) result.errors.push({ path: row.path, message: 'Attachment imports are still pending. Finish or cancel them before reviewing storage again.' })
    }
  } catch { result.errors.push({ path: draft?.path ?? '', message: 'Saved editor drafts could not be inspected.' }) }
  return result
}

/** Read original recovery entries, including inactive modules; this is not a live-window lease. */
export function persistedAttachmentReferences(workspaceId: string): AttachmentReferences {
  const result = emptyAttachmentReferences()
  try {
    if (typeof localStorage === 'undefined') throw new Error('Storage unavailable.')
    const prefixes = ['rove.documents.pending.v2.', 'rove.documents.pending.v1.', 'rove.editor.draft.v1.'].map(prefix => prefix + workspaceId + ':')
    let length = 0
    if (!Number.isSafeInteger(localStorage.length) || localStorage.length > 10000) throw new Error('Unbounded draft storage.')
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index)
      if (!key || !prefixes.some(prefix => key.startsWith(prefix))) continue
      try {
        const text = localStorage.getItem(key)
        if (!text || text === 'undefined' || text === 'null') continue
        length += text.length
        if (length > 16 * 1024 * 1024) throw new Error('Draft storage exceeds the review limit.')
        const value = JSON.parse(text)
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid recovery data.')
        const observed = key.startsWith(prefixes[2]!) ? sourceRecoveryAttachments(value) : nativeRecoveryAttachments(value)
        for (const row of observed.references) row.use.owner = 'recovery:' + key
        result.references.push(...observed.references); result.errors.push(...observed.errors)
      } catch { result.errors.push({ path: key, message: 'Saved editor drafts could not be inspected.' }) }
      if (length > 16 * 1024 * 1024) break
    }
  } catch { result.errors.push({ path: '', message: 'Saved editor drafts could not be inspected.' }) }
  return result
}
