import type { BlockTransferPreview, BlockTransferRequest } from '../shared/document-block-transfer.js'
import type { SavedDocument } from '../shared/document-discovery.js'
import type { DocumentRead } from '../shared/document-edits.js'
import type { DocumentSession } from './documents.js'
import type { MarkdownTransferTarget } from './content-transfer-target.js'
import { markdownTransferConversion, nativeTransferConversion, type TransferConversion } from './content-transfer-conversion.js'
import { externalTransferOrigin } from './content-transfer-origin.js'

export interface PreparedContentTransfer {
  preview: BlockTransferPreview; reviewRequired: boolean;
  validate(): Promise<void>; release(): Promise<void>;
}

/** Review and direct manipulation share the maintained converter and journal.
 * Converted resource leases survive until apply, cancellation or module stop. */
export async function prepareContentTransfer(notes: DocumentSession, source: DocumentRead | MarkdownTransferTarget, ids: string[], kind: 'copy' | 'move',
  destination: SavedDocument, position: Pick<BlockTransferRequest, 'parent' | 'after' | 'destinationOffset' | 'destinationList'>, check: () => void, signal: AbortSignal): Promise<PreparedContentTransfer> {
  let conversion: TransferConversion | undefined
  const validateTarget = () => { signal.throwIfAborted(); check() }
  try {
    validateTarget()
    const external = externalTransferOrigin(source)
    await external?.validate(); validateTarget()
    const original = 'document' in source && !external ? notes.readDocument(source.documentId) : source
    if ('document' in original && destination.kind === 'markdown') conversion = await nativeTransferConversion(original, ids, destination.path, notes, signal)
    else if (!('document' in original) && destination.kind === 'document') conversion = await markdownTransferConversion(original, original.range, notes, signal)
    validateTarget()
    const preview = await notes.previewContentTransfer({ kind, source: source.path, sourceVersion: original.version, destination: destination.path, destinationVersion: destination.version,
      ids, ...(!('document' in source) ? { range: source.range } : {}), ...(conversion ? { conversion: conversion.value } : {}), ...position }, validateTarget, 'document' in source && !external ? source : undefined, external?.token)
    validateTarget()
    return { preview, reviewRequired: !!conversion?.reviewRequired || !('document' in source) && source.expanded === true,
      validate: async () => { validateTarget(); await external?.validate(); await conversion?.validate(); validateTarget() }, release: async () => { await conversion?.release() } }
  } catch (error) { await conversion?.release(); throw error }
}
