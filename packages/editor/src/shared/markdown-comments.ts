import { validateSourceAttachments, type SourceAttachment } from './source-attachments.js'
import type { DocumentBlock } from './document.js'
import { validateCommentBody, validateDocumentComments, type DocumentComment, type DocumentThread } from './document-comments.js'
import { markdownTree } from './markdown-links.js'

export interface MarkdownCommentPassage { from: number; text: string; before: string; after: string }
export interface MarkdownSuggestion {
  passage: MarkdownCommentPassage; replacement: string;
  decision?: { accepted: boolean; at: string; by: string };
}
export interface MarkdownComment extends Omit<DocumentComment, 'suggestion'> { suggestion?: MarkdownSuggestion }
export interface MarkdownThread extends Omit<DocumentThread, 'anchors' | 'comments'> { passage: MarkdownCommentPassage; comments: Record<string, MarkdownComment> }
export type MarkdownComments = Record<string, MarkdownThread>
export interface MarkdownCommentDraft {
  documentId: string; slot: number; body: DocumentBlock[]; passage?: MarkdownCommentPassage; replacement?: string; attachments?: SourceAttachment[];
  threadId?: string; edit?: { id: string; updatedAt: string; body: DocumentBlock[] };
}
export interface MarkdownDiscussionData { threads: MarkdownComments; region?: { from: number; to: number }; warning?: string }
const marker = '<!-- rove:discussions:'
const opening = marker + 'v1\n'
export const markdownCommentWarning = 'Markdown discussion data is invalid or unsupported. Its source has been kept. Review it in Markdown source before posting.'
const normalized = (text: string) => text.replace(/\r\n/g, '\n')
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const uuid = (value: unknown) => typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value)
const invalid = () => { throw new Error(markdownCommentWarning) }
export function markdownSuggestionIssue(passage: MarkdownCommentPassage, replacement: string) {
  if (typeof replacement !== 'string' || replacement.length > 65536 || replacement.includes('\0'))
    return 'Markdown suggestions support up to 65,536 replacement characters without null bytes.' as const
  if (normalized(replacement) === passage.text) return 'Change at least one selected passage before posting a suggestion.' as const
}
export function validateMarkdownSuggestion(value: unknown): asserts value is MarkdownSuggestion {
  if (!object(value)) invalid()
  const suggestion = value as unknown as MarkdownSuggestion
  validateMarkdownPassage(suggestion.passage)
  if (markdownSuggestionIssue(suggestion.passage, suggestion.replacement)) invalid()
  if (suggestion.decision !== undefined && (!object(suggestion.decision) || typeof suggestion.decision.accepted !== 'boolean'
    || typeof suggestion.decision.at !== 'string' || !Number.isFinite(Date.parse(suggestion.decision.at)) || !uuid(suggestion.decision.by))) invalid()
}
export function validateMarkdownPassage(value: unknown): asserts value is MarkdownCommentPassage {
  if (!object(value) || !Number.isSafeInteger(value.from) || (value.from as number) < 0
    || typeof value.text !== 'string' || !value.text.trim() || value.text.length > 65536
    || typeof value.before !== 'string' || value.before.length > 64 || typeof value.after !== 'string' || value.after.length > 64) invalid()
}
export function validateMarkdownComments(value: unknown): asserts value is MarkdownComments {
  if (!object(value)) invalid()
  const native = Object.create(null) as Record<string, DocumentThread>
  for (const [id, item] of Object.entries(value as MarkdownComments)) {
    if (!object(item)) invalid()
    validateMarkdownPassage(item.passage)
    if (item.quote !== item.passage.text || !object(item.comments)) invalid()
    const comments: Record<string, DocumentComment> = Object.create(null)
    for (const [key, comment] of Object.entries(item.comments)) {
      if (!object(comment)) invalid()
      if (comment.suggestion !== undefined) validateMarkdownSuggestion(comment.suggestion)
      const { suggestion: _suggestion, ...ordinary } = comment
      comments[key] = ordinary
    }
    native[id] = { ...item, anchors: [], comments }
  }
  validateDocumentComments(native)
}
export function readMarkdownComments(source: string): MarkdownDiscussionData {
  if (!source.includes(marker)) return { threads: {} }
  const nodes = (markdownTree(source).children ?? []).filter(node => node.type === 'html' && node.value?.startsWith(marker))
  if (!nodes.length) return { threads: {} }
  if (nodes.length !== 1) return { threads: {}, warning: markdownCommentWarning }
  const node = nodes[0]!, from = node.position!.start.offset!, to = node.position!.end.offset!, raw = normalized(source.slice(from, to))
  try {
    if (!raw.startsWith(opening) || !raw.endsWith('\n-->')) invalid()
    const value: unknown = JSON.parse(raw.slice(opening.length, -4))
    if (!object(value) || Object.keys(value).some(key => key !== 'threads')) invalid()
    validateMarkdownComments((value as { threads: unknown }).threads)
    return { threads: (value as { threads: MarkdownComments }).threads, region: { from, to } }
  } catch { return { threads: {}, warning: markdownCommentWarning } }
}
/** Patch only the metadata region. The original file owner retains all other bytes. */
export function writeMarkdownComments(source: string, threads: MarkdownComments) {
  const current = readMarkdownComments(source)
  if (current.warning) invalid()
  validateMarkdownComments(threads)
  const eol = /\r?\n/.exec(source)?.[0] ?? '\n'
  const json = JSON.stringify({ threads }, null, 2).replace(/[<>&]/g, character => '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0'))
  const record = (opening + json + '\n-->').replace(/\n/g, eol)
  const next = current.region ? source.slice(0, current.region.from) + record + source.slice(current.region.to)
    : source + (source.endsWith(eol + eol) ? '' : source.endsWith(eol) ? eol : eol + eol) + record + eol
  if (!readMarkdownComments(next).region) throw new Error('Close the unfinished Markdown code fence or HTML block before posting a discussion.')
  return next
}
/** Reusable content must not inherit an unrelated document's discussions. */
export function withoutMarkdownComments(source: string, from = 0, to = source.length) {
  const current = readMarkdownComments(source)
  if (current.warning) invalid()
  const region = current.region
  if (!region || region.to <= from || region.from >= to) return source.slice(from, to)
  if (region.from < from || region.to > to) throw new Error('Select the complete discussion record or only Markdown body content.')
  return source.slice(from, region.from) + source.slice(region.to, to)
}
export function captureMarkdownPassage(source: string, from: number, to: number): MarkdownCommentPassage {
  const text = normalized(source), data = readMarkdownComments(text)
  if (data.warning) invalid()
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to > text.length || from >= to
    || !text.slice(from, to).trim() || to - from > 65536 || data.region && from < data.region.to && to > data.region.from)
    throw new Error('Select text before adding a comment.')
  // Metadata is not passage context; posting the first discussion must not make
  // a selection near EOF stale when the HTML record is appended.
  const bodyEnd = data.region && to <= data.region.from ? data.region.from : text.length
  return { from, text: text.slice(from, to), before: text.slice(Math.max(0, from - 64), from), after: text.slice(to, Math.min(to + 64, bodyEnd)).trimEnd() }
}
export function resolveMarkdownPassage(source: string, passage: MarkdownCommentPassage, data = readMarkdownComments(normalized(source))) {
  const text = normalized(source)
  if (data.warning) return
  let match: { from: number; to: number } | undefined, at = text.indexOf(passage.text)
  while (at !== -1) {
    const to = at + passage.text.length
    if ((!data.region || to <= data.region.from || at >= data.region.to)
      && text.slice(Math.max(0, at - passage.before.length), at) === passage.before
      && text.slice(to, Math.min(to + passage.after.length, data.region && to <= data.region.from ? data.region.from : text.length)) === passage.after) {
      if (match) return
      match = { from: at, to }
    }
    at = text.indexOf(passage.text, at + 1)
  }
  return match
}
export function validateMarkdownCommentDraft(value: unknown): asserts value is MarkdownCommentDraft {
  if (!object(value)) invalid()
  const draft = value as unknown as MarkdownCommentDraft
  if (!uuid(draft.documentId) || ![0, 1].includes(draft.slot)) invalid()
  if (!validateSourceAttachments(draft.attachments, normalized(draft.replacement ?? '').length)
    || draft.attachments?.length && draft.replacement === undefined) invalid()
  validateCommentBody(draft.body, true)
  if (draft.threadId !== undefined) {
    if (!uuid(draft.threadId) || draft.passage !== undefined || draft.replacement !== undefined) invalid()
    if (draft.edit) {
      if (!uuid(draft.edit.id) || typeof draft.edit.updatedAt !== 'string' || !Number.isFinite(Date.parse(draft.edit.updatedAt))) invalid()
      validateCommentBody(draft.edit.body)
    }
  } else {
    if (draft.edit !== undefined) invalid(); validateMarkdownPassage(draft.passage)
    // Keep incomplete or over-limit input private so it can be corrected.
    if (draft.replacement !== undefined && typeof draft.replacement !== 'string') invalid()
  }
}
