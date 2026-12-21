import { validateDraft, type Draft } from './controller.js'
import { documentText, validateDocument, type NoteRecord } from '../shared/document.js'
import type { DocumentRecovery } from './documents.js'

type RecoveryStorage = Pick<Storage, 'length' | 'key' | 'getItem'>
export interface RecipientLocalCopy { title: string; path: string; text: string; preview: string; name: string; type: string }
export interface RecipientRecoveryRecord { key: string; raw: string; copies: RecipientLocalCopy[]; incomplete: boolean }
export const recipientRecoveryUnavailable = 'Local copies could not be read. Browser storage may be unavailable.'
export const recipientRecoveryChanged = 'This local copy changed. Refresh it before downloading.'
const prefixes = ['rove.documents.pending.v2.', 'rove.documents.pending.v1.', 'rove.editor.draft.v1.']
export const recipientRecoveryFields = {
  native: ['current', 'dirty', 'documents', 'bases', 'sources', 'commentDrafts'],
  source: ['previousPath', 'commentDrafts', 'id', 'path', 'fileIdentity', 'text', 'base', 'unbased', 'version', 'anchor', 'head', 'eol', 'markdownMode', 'reading', 'readingPosition', 'attachments', 'others', 'sourcePanes', 'activeSourcePane'],
}
/** Identify an original record without interpreting its potentially damaged data. */
export function recipientRecoveryIdentity(key: string, origin: string): string | undefined {
  const prefix = prefixes.find(prefix => key.startsWith(prefix))
  if (!prefix || !key.endsWith(':recipient')) return
  const identity = key.slice(prefix.length, -':recipient'.length), start = 'document-invitation:' + origin + ':'
  if (identity.startsWith(start) && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(identity.slice(start.length))) return identity
}
const name = (path: string, fallback: string) => path.split(/[\\/]/).at(-1)?.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 240) || fallback

/** A read-only projection of the original Store records, never another owner
 * of recovery, credentials or attachment access. No editor is constructed. */
export function recipientLocalCopies(origin: string, storage: RecoveryStorage): { records: RecipientRecoveryRecord[]; error?: string } {
  const records: RecipientRecoveryRecord[] = []
  try {
    if (!Number.isSafeInteger(storage.length) || storage.length > 10000) throw new Error(recipientRecoveryUnavailable)
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => !!key).sort()
    let size = 0
    for (const key of keys) {
      if (!recipientRecoveryIdentity(key, origin)) continue
      const index = prefixes.findIndex(prefix => key.startsWith(prefix))
      const raw = storage.getItem(key)
      if (raw === null) continue
      // This bounds local presentation work, not retention. Never remove or
      // rewrite a record that is too large or cannot be interpreted here.
      size += raw.length
      if (size > 32 * 1024 * 1024) throw new Error(recipientRecoveryUnavailable)
      const record: RecipientRecoveryRecord = { key, raw, copies: [], incomplete: false }
      try {
        const value = JSON.parse(raw)
        if (index === 2) {
          const draft = validateDraft(value as Draft)
          for (const row of [draft, ...draft.others ?? []]) {
            record.incomplete ||= Object.keys(row).some(key => !recipientRecoveryFields.source.includes(key))
            if (!row.path && !row.text && !row.attachments?.length && !Object.keys(row.commentDrafts ?? {}).length) continue
            record.copies.push({ title: name(row.path, 'document.md'), path: row.path, text: row.text, preview: row.text.slice(0, 12000), name: name(row.path, 'document.md'), type: 'text/markdown' })
            record.incomplete ||= !!row.attachments?.length || !!Object.keys(row.commentDrafts ?? {}).length
          }
        } else {
          const recovery = value as DocumentRecovery
          if (!recovery || typeof recovery.dirty !== 'boolean' || recovery.documents !== undefined && (!Array.isArray(recovery.documents) || recovery.documents.length > 256)) throw new Error('Invalid recovery.')
          const documents = [...recovery.documents ?? []]
          if (recovery.current && !documents.some(row => JSON.stringify(row) === JSON.stringify(recovery.current))) documents.push(recovery.current)
          record.incomplete ||= Object.keys(recovery).some(key => !recipientRecoveryFields.native.includes(key))
            || !documents.length && !!Object.keys(recovery.bases ?? {}).length
          for (const row of documents) {
            try {
              if (!row || typeof row.path !== 'string' || row.path.length > 4096) throw new Error('Invalid path.')
              const document = validateDocument((row as NoteRecord).document)
              record.copies.push({ title: document.title, path: row.path, text: JSON.stringify(document, null, 2) + '\n', preview: documentText(document.blocks).slice(0, 12000), name: name(row.path, 'document.rove.json'), type: 'application/json' })
            } catch { record.incomplete = true }
          }
          // Unapplied source and discussion drafts belong to their original
          // recovery owners. Keep their exact data in the record download.
          record.incomplete ||= !!Object.keys(recovery.sources ?? {}).length || !!Object.keys(recovery.commentDrafts ?? {}).length || recovery.dirty && !documents.length
        }
      } catch { record.incomplete = true }
      if (record.copies.length || record.incomplete) records.push(record)
    }
    return { records }
  } catch { return { records, error: recipientRecoveryUnavailable } }
}

export function recipientLocalDownload(storage: Pick<Storage, 'getItem'>, record: RecipientRecoveryRecord, copy?: number) {
  let current: string | null
  try { current = storage.getItem(record.key) } catch { throw new Error(recipientRecoveryUnavailable) }
  if (current !== record.raw) throw new Error(recipientRecoveryChanged)
  if (copy === undefined) return { text: record.raw, name: 'document.recovery.json', type: 'application/json' }
  const value = record.copies[copy]
  if (!value) throw new Error(recipientRecoveryChanged)
  return { text: value.text, name: value.name, type: value.type }
}
