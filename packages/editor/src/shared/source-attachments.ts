import { isNotePath } from './files.js'
import { managedAssetPath } from './media.js'
import { webAddress } from './document-web.js'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { validateMarkdownImageValue, type MarkdownImageValue } from './markdown-image-presentation.js'

/** Only original-provider receipts are durable; browser File objects stay in memory. */
export interface SourceAttachment {
  id: string; name: string; mediaType: string; at: number | null;
  ref?: FileAttachmentRef; error?: string; folder?: string;
  replace?: SourceReplacement;
  batch?: string;
  image?: { previous: { path?: string; href: string; title?: string }; value: MarkdownImageValue };
}
export interface SourceReplacement { from: number; to: number; text: string; kind?: 'image' }
export function validSourceReplacement(value: unknown, length: number): value is SourceReplacement {
  const item = value as SourceReplacement | undefined
  return !!item && Number.isSafeInteger(item.from) && Number.isSafeInteger(item.to) && item.from >= 0 && item.to > item.from
    && item.to <= length && typeof item.text === 'string' && item.text.length === item.to - item.from
    && (item.kind === 'image' ? item.text.length <= 1048576 && !/[\r\0]/.test(item.text) : item.kind === undefined && item.text.length <= 1024 && !/[\r\n\0]/.test(item.text))
}
function validImage(value: SourceAttachment['image']) {
  try {
    if (!value || !value.previous || typeof value.previous.href !== 'string' || value.previous.href.length > 1048576
      || value.previous.title !== undefined && (typeof value.previous.title !== 'string' || value.previous.title.length > 1048576)) return false
    // Note destinations exclude managed assets; an existing image can live there.
    if (value.previous.path === undefined) webAddress(value.previous.href)
    else if (!isNotePath(value.previous.path, true)) managedAssetPath(value.previous.path)
    validateMarkdownImageValue(value.value); return true
  } catch { return false }
}
export function validateSourceAttachments(value: unknown, length: number): value is SourceAttachment[] {
  if (value === undefined) return true
  if (!Array.isArray(value) || value.length > 32 || new Set(value.map(item => item?.id)).size !== value.length) return false
  return value.every(item => item && typeof item.id === 'string' && /^[\da-f-]{36}$/.test(item.id) && typeof item.name === 'string' && item.name.length <= 512
    && typeof item.mediaType === 'string' && item.mediaType.length < 256 && (item.at === null || Number.isSafeInteger(item.at) && item.at >= 0 && item.at <= length)
    && (item.batch === undefined || typeof item.batch === 'string' && /^[\da-f-]{36}$/.test(item.batch))
    && (item.folder === undefined || isNotePath(item.folder, true))
    && (item.replace === undefined || validSourceReplacement(item.replace, length) && item.at === item.replace.to)
    && (item.image === undefined ? item.replace?.kind !== 'image' : validImage(item.image) && !item.batch && item.mediaType.startsWith('image/') && (!item.replace || item.replace.kind === 'image'))
    && (item.error === undefined || typeof item.error === 'string') && (item.ref === undefined || item.ref && /^sha256:[a-f0-9]{64}$/.test(item.ref.attachmentId)
      && typeof item.ref.name === 'string' && Number.isSafeInteger(item.ref.bytes) && item.ref.bytes >= 0 && item.ref.bytes <= 256 * 1024 * 1024))
}
