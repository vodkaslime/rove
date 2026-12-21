import { isNotePath } from './files.js'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { DocumentBlock, Json } from './document.js'
import { inlineImageType, mapInlineImages } from './document-inline-images.js'

const marker = 'rovePendingAttachment'
export interface PendingAttachment { blockId: string; ref: FileAttachmentRef; mediaType: string; previousUrl: string; folder?: string; inlineUrl?: string }
export const pendingInlineImage = (url: string) => /^rove-pending-image:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(url)

/** Inline receipts identify a unique placeholder in one original block. */
export function attachmentTargetUrl(block: DocumentBlock | undefined, inlineUrl?: string): string | undefined {
  if (!block) return
  if (!inlineUrl) return String(block.props?.url ?? '')
  let count = 0
  if (block.content) mapInlineImages(block.content, props => { if (props.url === inlineUrl) count++; return {} })
  return count === 1 ? inlineUrl : undefined
}

const receipts = (block: DocumentBlock): PendingAttachment[] => {
  const value = block.props?.[marker]
  return (value === undefined ? [] : Array.isArray(value) ? value : [value]) as unknown as PendingAttachment[]
}
export function findDocumentBlock(blocks: DocumentBlock[], id: string): DocumentBlock | undefined {
  for (const block of blocks) {
    if (block.id === id) return block
    const child = findDocumentBlock(block.children ?? [], id)
    if (child) return child
  }
}
function mapBlock(blocks: DocumentBlock[], id: string, edit: (block: DocumentBlock) => DocumentBlock): DocumentBlock[] {
  return blocks.map(block => block.id === id ? edit(block) : block.children ? { ...block, children: mapBlock(block.children, id, edit) } : block)
}
/** A receipt names already durable bytes in the original attachment store, never a local File or blob URL. */
export function stageAttachment(blocks: DocumentBlock[], pending: PendingAttachment): DocumentBlock[] {
  return mapBlock(blocks, pending.blockId, block => {
    pendingAttachments([block])
    const peers = receipts(block).filter(value => value.inlineUrl !== pending.inlineUrl)
    if (peers.length >= 256) throw new Error('The pending attachment receipt is invalid. Its original data is retained.')
    const value = !pending.inlineUrl && !peers.length ? pending : [...peers, pending]
    return { ...block, props: { ...block.props, [marker]: value as unknown as Json } }
  })
}
export function ownsAttachmentReceipt(block: DocumentBlock | undefined, pending: PendingAttachment): boolean {
  return !!block && receipts(block).filter(value => JSON.stringify(value) === JSON.stringify(pending)).length === 1
}
export function completeAttachment(blocks: DocumentBlock[], pending: PendingAttachment, url: string): DocumentBlock[] {
  return mapBlock(blocks, pending.blockId, block => {
    const props = { ...block.props }
    // A replaced image or a newer upload must not be overwritten by an old receipt.
    if (!ownsAttachmentReceipt(block, pending)) return block
    const peers = receipts(block).filter(value => JSON.stringify(value) !== JSON.stringify(pending))
    if (peers.length) props[marker] = peers as unknown as Json
    else delete props[marker]
    if (attachmentTargetUrl(block, pending.inlineUrl) !== pending.previousUrl) return { ...block, props }
    if (!pending.inlineUrl) return { ...block, props: { ...props, url } }
    return { ...block, props, content: mapInlineImages(block.content!, image => ({ type: inlineImageType, props: { ...image, url: image.url === pending.inlineUrl ? url : image.url } })) }
  })
}
export function pendingAttachments(blocks: DocumentBlock[]): PendingAttachment[] {
  const pending: PendingAttachment[] = []
  for (const block of blocks) {
    const values = receipts(block), identities = new Set<string | undefined>()
    if (values.length > 256 || block.props?.[marker] !== undefined && !values.length) throw new Error('The pending attachment receipt is invalid. Its original data is retained.')
    for (const value of values) {
      if (!value || value.blockId !== block.id || !/^sha256:[a-f0-9]{64}$/.test(value.ref?.attachmentId)
        || typeof value.ref?.name !== 'string' || !Number.isSafeInteger(value.ref?.bytes) || value.ref.bytes < 0 || value.ref.bytes > 256 * 1024 * 1024
        || value.folder !== undefined && !isNotePath(value.folder, true)
        || typeof value.mediaType !== 'string' || typeof value.previousUrl !== 'string'
        || value.inlineUrl !== undefined && (!pendingInlineImage(value.inlineUrl) || value.previousUrl !== value.inlineUrl)
        || identities.has(value.inlineUrl)) throw new Error('The pending attachment receipt is invalid. Its original data is retained.')
      identities.add(value.inlineUrl)
      pending.push(value)
    }
    pending.push(...pendingAttachments(block.children ?? []))
  }
  return pending
}
export function hasPendingAttachments(blocks: DocumentBlock[]): boolean {
  return blocks.some(block => block.props?.[marker] !== undefined || hasPendingAttachments(block.children ?? []))
}
