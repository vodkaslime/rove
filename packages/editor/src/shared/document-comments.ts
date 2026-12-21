import type { DocumentBlock } from './document.js'
import { validateBlockSuggestion, type DocumentBlockSuggestion } from './document-block-suggestions.js'

/** Comment bodies use BlockNote's paragraph/inline schema. Thread and reply maps
 * let the original three-way merge retain independent replies without ordering
 * conflicts. Author IDs are local attribution, never authentication. */
export interface CommentAnchor { blockId: string; from: number; to: number; text: string }
export interface CommentPassage { quote: string; anchors: CommentAnchor[]; blocks: Record<string, string> }
export interface DocumentSuggestion {
  passage: CommentPassage; replacements: string[];
  decision?: { accepted: boolean; at: string; by: string };
}
export interface DocumentComment {
  id: string; userId: string; createdAt: string; updatedAt: string; body?: DocumentBlock[]; deletedAt?: string;
  reactions?: Record<string, Record<string, string>>;
  suggestion?: DocumentSuggestion;
  blockSuggestion?: DocumentBlockSuggestion;
}
export interface DocumentThread {
  id: string; createdAt: string; initialCommentId?: string; quote: string; anchors: CommentAnchor[];
  comments: Record<string, DocumentComment>;
  resolution?: { resolved: boolean; at: string; by: string };
  deletedAt?: string;
}
export type DocumentComments = Record<string, DocumentThread>
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const identity = (value: unknown): value is string => typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value))
const invalid: () => never = () => { throw new Error('Invalid document comments.') }

export function validateCommentPassage(value: unknown): asserts value is CommentPassage {
  if (!record(value)) invalid()
  const passage = value as unknown as CommentPassage
  if (typeof passage.quote !== 'string' || !passage.quote.trim() || passage.quote.length > 65536
    || !Array.isArray(passage.anchors) || !passage.anchors.length || passage.anchors.length > 1000 || !record(passage.blocks)) invalid()
  for (const anchor of passage.anchors) {
    if (!anchor || typeof anchor.blockId !== 'string' || !anchor.blockId || anchor.blockId.length > 200
      || !Number.isSafeInteger(anchor.from) || !Number.isSafeInteger(anchor.to) || anchor.from < 0 || anchor.to <= anchor.from
      || typeof anchor.text !== 'string' || anchor.text.length !== anchor.to - anchor.from
      || !Object.hasOwn(passage.blocks, anchor.blockId) || typeof passage.blocks[anchor.blockId] !== 'string') invalid()
  }
  if (Object.keys(passage.blocks).some(id => !passage.anchors.some(anchor => anchor.blockId === id))) invalid()
}
export function suggestionIssue(passage: CommentPassage, replacements: string[]) {
  if (passage.anchors.length > 100 || replacements.length !== passage.anchors.length
    || replacements.some(value => typeof value !== 'string') || replacements.reduce((size, value) => size + value.length, 0) > 65536)
    return 'Suggestions support up to 100 selected text passages and 65,536 replacement characters.' as const
  if (replacements.every((value, index) => value === passage.anchors[index]!.text)) return 'Change at least one selected passage before posting a suggestion.' as const
}
export function validateDocumentSuggestion(value: unknown): asserts value is DocumentSuggestion {
  if (!record(value)) invalid()
  const suggestion = value as unknown as DocumentSuggestion
  validateCommentPassage(suggestion.passage)
  if (!Array.isArray(suggestion.replacements) || suggestionIssue(suggestion.passage, suggestion.replacements)) invalid()
  if (suggestion.decision !== undefined && (!record(suggestion.decision) || typeof suggestion.decision.accepted !== 'boolean'
    || !date(suggestion.decision.at) || !identity(suggestion.decision.by))) invalid()
}

export function validateCommentBody(value: unknown, draft = false): asserts value is DocumentBlock[] {
  if (!Array.isArray(value) || !value.length || (!draft && value.length > 100)) invalid()
  let size = 0
  const inline = (value: unknown, depth: number) => {
    if (depth > 2 || !Array.isArray(value)) invalid()
    for (const item of value as unknown[]) {
      if (!record(item)) invalid()
      const part = item as Record<string, unknown>
      if (part.type === 'text' && typeof part.text === 'string' && record(part.styles)) {
        size += part.text.length
        for (const [key, value] of Object.entries(part.styles)) if (!['bold', 'italic', 'underline', 'strike', 'code'].includes(key) || typeof value !== 'boolean') invalid()
      } else if (depth === 0 && part.type === 'link' && typeof part.href === 'string'
        && (draft ? /^(https?|ftps?|mailto|tel|callto|sms|cid|xmpp):/i : /^(https?:|mailto:)/i).test(part.href)) inline(part.content, depth + 1)
      else invalid()
    }
  }
  const ids = new Set<string>()
  for (const item of value as unknown[]) {
    if (!record(item) || typeof item.id !== 'string' || !item.id || item.id.length > 200 || ids.has(item.id) || item.type !== 'paragraph' || (item.children !== undefined && (!Array.isArray(item.children) || item.children.length))) invalid()
    ids.add(item.id as string); inline(item.content, 0)
  }
  if (!draft && size > 65536) invalid()
}
export function validateDocumentComments(value: unknown): asserts value is DocumentComments | undefined {
  if (value === undefined) return
  if (!record(value) || Object.keys(value).length > 10000) invalid()
  let count = 0
  for (const [id, item] of Object.entries(value as Record<string, unknown>)) {
    if (!identity(id) || !record(item)) invalid()
    const thread = item as unknown as DocumentThread
    if (thread.id !== id || !date(thread.createdAt) || typeof thread.quote !== 'string' || thread.quote.length > 65536
      || !Array.isArray(thread.anchors) || thread.anchors.length > 1000 || !record(thread.comments)
      || thread.deletedAt !== undefined && !date(thread.deletedAt)) invalid()
    if (thread.initialCommentId !== undefined && (!identity(thread.initialCommentId) || !Object.hasOwn(thread.comments, thread.initialCommentId))) invalid()
    if (thread.resolution && (!record(thread.resolution) || typeof thread.resolution.resolved !== 'boolean' || !date(thread.resolution.at) || !identity(thread.resolution.by))) invalid()
    for (const anchor of thread.anchors) if (!anchor || typeof anchor.blockId !== 'string' || !anchor.blockId || anchor.blockId.length > 200
      || !Number.isSafeInteger(anchor.from) || !Number.isSafeInteger(anchor.to) || anchor.from < 0 || anchor.to <= anchor.from
      || typeof anchor.text !== 'string' || anchor.text.length !== anchor.to - anchor.from || anchor.text.length > 65536) invalid()
    for (const [key, comment] of Object.entries(thread.comments)) {
      if (++count > 50000 || !identity(key) || !comment || comment.id !== key || !identity(comment.userId) || !date(comment.createdAt) || !date(comment.updatedAt)) invalid()
      if (comment.deletedAt !== undefined) { if (!date(comment.deletedAt) || comment.body !== undefined) invalid() }
      else validateCommentBody(comment.body)
      if (comment.suggestion !== undefined) validateDocumentSuggestion(comment.suggestion)
      if (comment.blockSuggestion !== undefined) {
        if (comment.suggestion !== undefined) invalid()
        validateBlockSuggestion(comment.blockSuggestion)
      }
      if (comment.reactions !== undefined) {
        if (!record(comment.reactions)) invalid()
        for (const [emoji, users] of Object.entries(comment.reactions)) {
          if (!emoji || emoji.length > 64 || !record(users)) invalid()
          for (const [user, time] of Object.entries(users)) if (!identity(user) || !date(time)) invalid()
        }
      }
    }
  }
}
