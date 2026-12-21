import { nativeRecoveryAttachments, sourceRecoveryAttachments, collectNativeAttachments, collectSourceAttachments, emptyAttachmentReferences } from './attachment-owners.js'
import { validRecipientIdentity, validateRecipientRecovery } from './recipient-offline-editor.js'
import { acquireRecipientOwnership } from './recipient-ownership.js'
import { RecipientCopyStorage, privateFilesChanged, type RecipientPrivateAsset, type RecipientSavedCopy } from './recipient-saved-copy.js'
import { pendingAttachments } from '../shared/document-attachments.js'
import type { DocumentAccessResource } from '../shared/document-access.js'
import type { DocumentRecovery } from './documents.js'
import type { Draft } from './controller.js'
import { parseDocumentSource } from '../shared/document-source.js'

export const privateFilesUnreviewable = 'Some retained drafts or pending uploads cannot be checked. Finish or recover them before removing local files.'
export interface RecipientFileReview {
  identity: string; title: string; state: string;
  files: { resource: DocumentAccessResource; protected: boolean }[];
  blocked: boolean;
}
const prefixes = ['rove.documents.pending.v2.', 'rove.documents.pending.v1.', 'rove.editor.draft.v1.']
type RecoveryRows = { key: string; raw: string | null }[]
const resourceValue = (r: DocumentAccessResource) => [r.id, r.path, r.version, r.name, r.mediaType, r.bytes]
export function recipientFileRecovery(identity: string, origin: string, storage: Pick<Storage, 'getItem'>): RecoveryRows {
  if (!validRecipientIdentity(identity, origin)) throw new Error(privateFilesUnreviewable)
  let total = 0
  return prefixes.map(prefix => {
    const key = prefix + identity + ':recipient', raw = storage.getItem(key)
    if (raw !== null && (total += raw.length) > 32 * 1024 * 1024) throw new Error(privateFilesUnreviewable)
    return { key, raw }
  })
}

/** Original recovery collectors remain the authority for document, base,
 * source and private-suggestion references. This does not construct editors. */
export function inspectRecipientFiles(identity: string, origin: string, recovery: RecoveryRows, copy: RecipientSavedCopy | undefined, assets: RecipientPrivateAsset[]): RecipientFileReview {
  const observed = emptyAttachmentReferences(), keep = new Set<string>(), paths = new Set(assets.map(row => row.resource.path)); let blocked = false, title = ''
  for (const { key, raw } of recovery) {
    if (raw === null) continue
    try {
      if (validateRecipientRecovery(key, raw, origin) !== identity) throw new Error(privateFilesUnreviewable)
      if (key.startsWith(prefixes[2]!)) {
        const draft = JSON.parse(raw) as Draft, found = sourceRecoveryAttachments(draft)
        observed.references.push(...found.references); observed.errors.push(...found.errors)
        title ||= draft.path.split('/').at(-1) ?? ''
      } else {
        const value = JSON.parse(raw) as DocumentRecovery, found = nativeRecoveryAttachments(value)
        observed.references.push(...found.references); observed.errors.push(...found.errors)
        // Legacy clean current records are still retained content, even when
        // they are not an unsaved draft in the shared attachment collector.
        if (value.current) collectNativeAttachments(observed, value.current, 'session')
        const records = [...value.documents ?? [], ...value.current ? [value.current] : [], ...Object.values(value.bases ?? {}), ...Object.values(value.sources ?? {}).map(row => row.record)]
        if (records.some(row => pendingAttachments(row.document.blocks).length)) blocked = true
        for (const draft of Object.values(value.sources ?? {})) if (pendingAttachments(parseDocumentSource(draft.text, draft.record.document).blocks).length) blocked = true
        title ||= records[0]?.document.title ?? Object.values(value.sources ?? {})[0]?.record.document.title ?? ''
      }
      // Preserve direct resource references in opaque values and legacy data
      // as well, including workspace-file URLs outside managed asset folders.
      const visit = (value: unknown): void => {
        if (typeof value === 'string') {
          if (paths.has(value)) keep.add(value)
          if (/^rove-(?:file|asset):/.test(value)) {
            const path = decodeURIComponent(value.slice(value.indexOf(':') + 1).split('#')[0]!)
            if (paths.has(path)) keep.add(path)
          }
        } else if (Array.isArray(value)) value.forEach(visit)
        else if (value && typeof value === 'object') Object.values(value).forEach(visit)
      }
      visit(JSON.parse(raw))
    } catch { blocked = true }
  }
  if (copy) {
    if (copy.id !== identity) blocked = true
    title ||= copy.document.kind === 'native' ? copy.document.record.document.title : copy.document.record.path.split('/').at(-1) ?? ''
    // Every explicitly retained reading attachment remains downloadable,
    // including files not currently referenced by the visible document.
    for (const row of copy.attachments) keep.add(row.resource.path)
    for (const document of [copy.document, ...copy.base ? [copy.base] : []]) {
      try {
        if (document.kind === 'native') collectNativeAttachments(observed, document.record, 'session')
        else collectSourceAttachments(observed, document.record.path, document.record.text, 'session')
      } catch { blocked = true }
    }
  }
  for (const row of observed.references) keep.add(row.reference.path)
  blocked ||= !!observed.errors.length
  const files = assets.map(row => ({ resource: { ...row.resource }, protected: blocked || keep.has(row.resource.path) })).sort((a, b) => a.resource.path.localeCompare(b.resource.path))
  const state = JSON.stringify({ identity, recovery, copy: copy && { ...copy, attachments: copy.attachments.map(row => resourceValue(row.resource)) }, files })
  return { identity, title, state, files, blocked }
}

export async function reviewRecipientFiles(identity: string, origin: string, signal?: AbortSignal) {
  const owner = await acquireRecipientOwnership(identity, signal)
  try {
    signal?.throwIfAborted()
    return await new RecipientCopyStorage().inspectPrivateFiles(identity, (copy, files) => inspectRecipientFiles(identity, origin, recipientFileRecovery(identity, origin, localStorage), copy, files))
  } finally { await owner.release() }
}

export async function removeRecipientFiles(review: RecipientFileReview, selected: readonly string[], origin: string, signal?: AbortSignal) {
  if (review.blocked || !selected.length || new Set(selected).size !== selected.length
    || selected.some(path => !review.files.some(row => row.resource.path === path && !row.protected))) throw new Error(privateFilesChanged)
  const owner = await acquireRecipientOwnership(review.identity, signal)
  try {
    const recovery = recipientFileRecovery(review.identity, origin, localStorage)
    return await new RecipientCopyStorage().removePrivateFiles(review.identity, (copy, rows) => {
      const current = inspectRecipientFiles(review.identity, origin, recovery, copy, rows)
      if (current.blocked || current.state !== review.state) throw new Error(privateFilesChanged)
      return [...selected]
    }, () => {
      if (JSON.stringify(recipientFileRecovery(review.identity, origin, localStorage)) !== JSON.stringify(recovery)) throw new Error(privateFilesChanged)
    }, signal)
  } finally { await owner.release() }
}
