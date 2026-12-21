import type { DocumentBlock, Json } from './document.js'
import { validateCommentBody, validateCommentPassage, type CommentPassage, type DocumentComment } from './document-comments.js'
import { validateBlockSuggestion, type DocumentBlockSuggestion } from './document-block-suggestions.js'
export type { CommentPassage } from './document-comments.js'

/** Private recovery data, never part of a shared document before posting. */
export interface DocumentCommentDraft {
  documentId: string
  slot: number
  body: DocumentBlock[]
  passage?: CommentPassage
  replacements?: string[]
  blockSuggestion?: DocumentBlockSuggestion
  threadId?: string
  edit?: { id: string; updatedAt: string; body: DocumentBlock[] }
}
export const commentDraftKey = (id: string, slot: number) => id + ':' + slot
export function commentDraftTarget(draft: Pick<DocumentCommentDraft, 'threadId' | 'edit'>, comments: Record<string, { deletedAt?: string; comments: Record<string, Pick<DocumentComment, 'deletedAt' | 'updatedAt' | 'body'>> }> | undefined) {
  if (!draft.threadId) return 'new' as const
  const thread = comments?.[draft.threadId]
  if (!thread || thread.deletedAt) return 'missing-thread' as const
  if (!draft.edit) return 'reply' as const
  const comment = thread.comments[draft.edit.id]
  if (!comment || comment.deletedAt) return 'deleted-comment' as const
  return comment.updatedAt === draft.edit.updatedAt && JSON.stringify(comment.body) === JSON.stringify(draft.edit.body) ? 'edit' as const : 'changed' as const
}

/** The maintained composer admits more link protocols than native publication.
 * Keep those links in private recovery and explain publication limits explicitly. */
export function commentBodyIssue(body: DocumentBlock[]) {
  let size = 0, unsupportedLink = false
  const inline = (value: unknown) => {
    if (!Array.isArray(value)) return
    for (const part of value) {
      if (part.type === 'text') size += part.text.length
      if (part.type === 'link') { unsupportedLink ||= !/^(https?:|mailto:)/i.test(part.href); inline(part.content) }
    }
  }
  for (const block of body) inline(block.content)
  if (body.length > 100 || size > 65536) return 'Comments can contain up to 100 paragraphs and 65,536 text characters.' as const
  if (unsupportedLink) return 'Comments support HTTP, HTTPS and email links. Change other links before posting.' as const
}
export function removeUnsupportedCommentLinks(body: DocumentBlock[]): DocumentBlock[] {
  validateCommentBody(body, true)
  return body.map(block => ({ ...block, content: (block.content as Json[]).flatMap(item => {
    const part = item as { type: string; href?: string; content?: Json[] }
    return part.type === 'link' && !/^(https?:|mailto:)/i.test(part.href!) ? part.content! : [item]
  }) }))
}
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const uuid = (value: unknown) => typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value)
export function validateCommentDraft(value: unknown): asserts value is DocumentCommentDraft {
  const invalid = () => { throw new Error('The recovered comment draft is invalid. Its data is retained.') }
  if (!object(value)) invalid()
  const draft = value as DocumentCommentDraft
  if (!uuid(draft.documentId) || ![0, 1].includes(draft.slot)) invalid()
  validateCommentBody(draft.body, true)
  if (draft.threadId !== undefined) {
    if (!uuid(draft.threadId) || draft.passage !== undefined || draft.replacements !== undefined || draft.blockSuggestion !== undefined) invalid()
    if (draft.edit !== undefined) {
      if (!object(draft.edit) || !uuid(draft.edit.id) || typeof draft.edit.updatedAt !== 'string' || !Number.isFinite(Date.parse(draft.edit.updatedAt))) invalid()
      validateCommentBody(draft.edit.body)
    }
  } else {
    if (draft.edit !== undefined) invalid()
    if (draft.blockSuggestion !== undefined) {
      if (draft.passage !== undefined || draft.replacements !== undefined || draft.blockSuggestion.decision !== undefined) invalid()
      validateBlockSuggestion(draft.blockSuggestion, true)
      return
    }
    try { validateCommentPassage(draft.passage) } catch { invalid() }
    if (draft.replacements !== undefined && (!Array.isArray(draft.replacements)
      || draft.replacements.length !== draft.passage!.anchors.length || draft.replacements.some(value => typeof value !== 'string'))) invalid()
  }
}
