import { MAX_DOCUMENT_BYTES, validateDocument, type NoteDocument, type NoteRecord } from './document.js'
import { isNotePath } from './files.js'

export interface DocumentSourceDraft { record: NoteRecord; text: string }
export const documentSource = (document: NoteDocument) => JSON.stringify(document, null, 2) + '\n'
export function sameDocumentContent(left: NoteDocument, right: NoteDocument) {
  const normalize = ({ updatedAt: _, ...document }: NoteDocument) => JSON.stringify(document, (_key, value) =>
    value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value)
  return normalize(left) === normalize(right)
}
export function validateSourceDraft(value: DocumentSourceDraft): DocumentSourceDraft {
  if (!value || typeof value.text !== 'string' || new TextEncoder().encode(value.text).length > MAX_DOCUMENT_BYTES
    || !value.record || typeof value.record.version !== 'string' || !isNotePath(value.record.path))
    throw new Error('The recovered document source is invalid. Its data is retained.')
  validateDocument(value.record.document); return value
}
export function parseDocumentSource(text: string, original: NoteDocument): NoteDocument {
  if (new TextEncoder().encode(text).length > MAX_DOCUMENT_BYTES) throw new Error('The document exceeds 16 MiB.')
  let value: unknown
  try { value = JSON.parse(text) } catch { throw new Error('Complete valid JSON before applying changes.') }
  const document = validateDocument(value)
  if (document.id !== original.id || document.createdAt !== original.createdAt) throw new Error('Document identity and creation time cannot be changed in source.')
  return { ...document, updatedAt: original.updatedAt }
}
