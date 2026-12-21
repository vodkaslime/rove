import { ThreadStore, ThreadStoreAuth, type ThreadData, type CommentData } from '@blocknote/core/comments'
import type { BlockNoteEditor } from '@blocknote/core'
import { closeHistory } from 'prosemirror-history'
import type { Node } from 'prosemirror-model'
import type { DocumentComments, DocumentThread, DocumentComment, DocumentSuggestion } from '../shared/document-comments.js'
import { validateCommentBody, validateDocumentComments, validateDocumentSuggestion } from '../shared/document-comments.js'
import { validateDocument, documentText } from '../shared/document.js'
import { validateBlockSuggestion, resolveBlockSuggestion, blockSuggestionOperations, type DocumentBlockSuggestion } from '../shared/document-block-suggestions.js'
import { editDocument, type DocumentProposal } from '../shared/document-edits.js'
import { TextSelection } from 'prosemirror-state'
import { captureCommentAnchors, resolveCommentPassage } from './document-comment-anchors.js'
import { selectionOperations, selectionTransaction, textSelectionSpans } from './document-selection.js'
import type { DocumentSession } from './documents.js'

/** UI availability uses the original pane/document guard. Local attribution is
 * deliberately not advertised as secure multi-user authorization. */
class LocalCommentAccess extends ThreadStoreAuth {
  constructor(private readonly writable: () => boolean) { super() }
  canCreateThread = () => this.writable()
  canAddComment = () => this.writable()
  canUpdateComment = () => this.writable()
  canDeleteComment = () => this.writable()
  canDeleteThread = () => this.writable()
  canResolveThread = () => this.writable()
  canUnresolveThread = () => this.writable()
  canAddReaction = () => this.writable()
  canDeleteReaction = () => this.writable()
}
const timestamp = () => new Date().toISOString()
function commentData(comment: DocumentComment): CommentData {
  const base = { type: 'comment' as const, id: comment.id, userId: comment.userId, createdAt: new Date(comment.createdAt), updatedAt: new Date(comment.updatedAt), metadata: { ...(comment.suggestion ? { suggestion: structuredClone(comment.suggestion) } : {}), ...(comment.blockSuggestion ? { blockSuggestion: structuredClone(comment.blockSuggestion) } : {}) },
    reactions: Object.entries(comment.reactions ?? {}).filter(([, users]) => Object.keys(users).length).map(([emoji, users]) => ({ emoji, userIds: Object.keys(users), createdAt: new Date(Object.values(users).sort()[0]!) })) }
  return comment.deletedAt ? { ...base, deletedAt: new Date(comment.deletedAt), body: undefined } : { ...base, body: structuredClone(comment.body) }
}
export function commentThreadData(thread: DocumentThread): ThreadData {
  const initial = thread.initialCommentId ?? Object.values(thread.comments).find(comment => comment.createdAt === thread.createdAt)?.id
  const comments = Object.values(thread.comments).sort((a, b) => Number(b.id === initial) - Number(a.id === initial) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
  return { type: 'thread', id: thread.id, createdAt: new Date(thread.createdAt), updatedAt: new Date([thread.createdAt, thread.resolution?.at ?? '', ...comments.map(comment => comment.updatedAt)].sort().at(-1)!),
    comments: comments.map(commentData), resolved: thread.resolution?.resolved ?? false,
    ...(thread.resolution ? { resolvedBy: thread.resolution.by, resolvedUpdatedAt: new Date(thread.resolution.at) } : {}),
    ...(thread.deletedAt ? { deletedAt: new Date(thread.deletedAt) } : {}), metadata: { quote: thread.quote } }
}

/** Adapter for the maintained BlockNote comments extension. All writes enter the
 * existing document buffer and therefore its autosave, recovery and conflicts. */
export class DocumentCommentStore extends ThreadStore {
  private readonly listeners = new Set<(threads: Map<string, ThreadData>) => void>()
  private value?: DocumentComments
  private threads = new Map<string, ThreadData>()
  private pending?: { id: string; doc: Node; anchor: number; head: number }
  private readonly stop: () => void
  private stopped = false
  constructor(private readonly notes: DocumentSession, private readonly id: string, private readonly epoch: number, private readonly slot: number,
    private readonly editor: () => BlockNoteEditor<any, any, any>, private readonly userId: string) {
    super(new LocalCommentAccess(() => !this.stopped && notes.canEditModuleBlock(id, epoch, slot)))
    this.refresh(); this.stop = notes.subscribe(() => this.refresh())
  }
  dispose() { this.stopped = true; this.stop(); this.listeners.clear() }
  private refresh() {
    const value = this.notes.document(this.id)?.current.document.comments
    if (value === this.value) return
    this.value = value; this.threads = new Map(Object.entries(value ?? {}).filter(([, thread]) => !thread.deletedAt).map(([id, thread]) => [id, commentThreadData(thread)]))
    // The upstream mark-status subscriber may dispatch. Defer until the original
    // editor transaction has finished and peer panes have received its steps.
    queueMicrotask(() => { if (!this.stopped) for (const listener of this.listeners) listener(this.threads) })
  }
  private change(work: (comments: DocumentComments) => void) {
    if (!this.auth.canCreateThread()) throw new Error('This document is not available for comments. Return to an editable pane and resolve pending changes.')
    const current = this.notes.document(this.id)!.current.document, value = structuredClone(current.comments ?? {})
    work(value); validateDocumentComments(value); validateDocument({ ...current, comments: value })
    this.notes.update({ comments: value }, { id: this.id, epoch: this.epoch }); this.refresh()
  }
  private thread(comments: DocumentComments, id: string) {
    const thread = comments[id]
    if (!thread || thread.deletedAt) throw new Error('This discussion is no longer available.')
    return thread
  }
  private comment(thread: DocumentThread, id: string) {
    const comment = thread.comments[id]
    if (!comment || comment.deletedAt) throw new Error('This comment is no longer available.')
    return comment
  }
  private body(value: unknown) { validateCommentBody(value); return structuredClone(value) }
  async createThread(options: Parameters<ThreadStore['createThread']>[0]) {
    return this.create(options.initialComment.body)
  }
  async createSuggestedThread(body: unknown, suggestion: DocumentSuggestion) {
    validateDocumentSuggestion(suggestion)
    return this.create(body, suggestion)
  }
  async createBlockSuggestedThread(value: unknown, suggestion: DocumentBlockSuggestion) {
    validateBlockSuggestion(suggestion)
    const current = this.notes.document(this.id)?.current.document
    if (!current || !resolveBlockSuggestion(current, suggestion)) throw new Error('The suggested blocks changed. Post a new suggestion for the current content.')
    // Validate the complete proposed document through the existing incoming
    // schema before saving a reviewable suggestion, without changing its body.
    const after = editDocument(current, blockSuggestionOperations(current, suggestion))
    this.notes.validateIncoming({ ...this.notes.document(this.id)!.current, document: after })
    const body = this.body(value), id = crypto.randomUUID(), commentId = crypto.randomUUID(), at = timestamp()
    this.change(comments => { comments[id] = { id, createdAt: at, initialCommentId: commentId,
      quote: (documentText(suggestion.before) || suggestion.before.map(block => block.type).join(', ')).slice(0, 65536), anchors: [],
      comments: { [commentId]: { id: commentId, userId: this.userId, createdAt: at, updatedAt: at, body, blockSuggestion: structuredClone(suggestion) } } } })
    return this.getThread(id)
  }
  private create(value: unknown, suggestion?: DocumentSuggestion) {
    const editor = this.editor(), state = editor.prosemirrorState, { anchor, head } = state.selection
    if (anchor === head || !state.doc.textBetween(Math.min(anchor, head), Math.max(anchor, head)).trim()) throw new Error('Select text before adding a comment.')
    if (suggestion) {
      const target = resolveCommentPassage(state.doc, suggestion.passage)
      if (!target || target.from !== Math.min(anchor, head) || target.to !== Math.max(anchor, head)) throw new Error('The selected passage changed. Select it again before commenting.')
    }
    const body = this.body(value), id = crypto.randomUUID(), commentId = crypto.randomUUID(), at = timestamp()
    // Attach in this synchronous operation, before returning a promise to the
    // maintained extension. A later focus or selection change cannot retarget it.
    const thread: DocumentThread = { id, createdAt: at, initialCommentId: commentId, quote: state.doc.textBetween(Math.min(anchor, head), Math.max(anchor, head), '\n'), anchors: [],
      comments: { [commentId]: { id: commentId, userId: this.userId, createdAt: at, updatedAt: at, body, ...(suggestion ? { suggestion: structuredClone(suggestion) } : {}) } } }
    this.change(comments => { comments[id] = thread })
    this.pending = { id, doc: state.doc, anchor, head }
    this.attach(id, editor)
    return this.getThread(id)
  }
  private attach(id: string, editor: BlockNoteEditor<any, any, any>) {
    const pending = this.pending
    if (!pending || pending.id !== id) return
    if (!this.auth.canCreateThread() || editor.prosemirrorState.doc !== pending.doc) throw new Error('The selected passage changed. Select it again before commenting.')
    const tr = closeHistory(editor.prosemirrorState.tr).addMark(Math.min(pending.anchor, pending.head), Math.max(pending.anchor, pending.head), editor.prosemirrorState.schema.marks.comment!.create({ threadId: id, orphan: false }))
    this.pending = undefined; editor.prosemirrorView.dispatch(tr)
  }
  async addThreadToDocument({ threadId, editor }: Parameters<NonNullable<ThreadStore['addThreadToDocument']>>[0]) { this.attach(threadId, editor) }
  async addComment({ threadId, comment }: Parameters<ThreadStore['addComment']>[0]) {
    const body = this.body(comment.body), id = crypto.randomUUID(), at = timestamp()
    const value: DocumentComment = { id, userId: this.userId, createdAt: at, updatedAt: at, body }
    this.change(comments => { this.thread(comments, threadId).comments[id] = value })
    return commentData(value)
  }
  async updateComment({ threadId, commentId, comment }: Parameters<ThreadStore['updateComment']>[0]) {
    const body = this.body(comment.body)
    this.change(comments => { const value = this.comment(this.thread(comments, threadId), commentId); value.body = body; value.updatedAt = timestamp() })
  }
  async rejectSuggestion(threadId: string, commentId: string) {
    this.change(comments => {
      const value = this.comment(this.thread(comments, threadId), commentId)
      const suggestion = value.suggestion ?? value.blockSuggestion
      if (!suggestion || suggestion.decision) throw new Error('This suggestion has already been decided or is unavailable.')
      suggestion.decision = { accepted: false, at: timestamp(), by: this.userId }; value.updatedAt = timestamp()
    })
  }
  async acceptSuggestion(threadId: string, commentId: string) {
    if (!this.auth.canCreateThread()) throw new Error('This document is not available for comments. Return to an editable pane and resolve pending changes.')
    const before = this.notes.readDocument(this.id), comment = this.comment(this.thread(before.document.comments ?? {}, threadId), commentId), suggestion = comment.suggestion
    if (comment.blockSuggestion) {
      if (comment.blockSuggestion.decision) throw new Error('This suggestion has already been decided or is unavailable.')
      const operations = blockSuggestionOperations(before.document, comment.blockSuggestion), after = editDocument(before.document, operations)
      const accepted = after.comments![threadId]!.comments[commentId]!
      accepted.blockSuggestion!.decision = { accepted: true, at: timestamp(), by: this.userId }; accepted.updatedAt = timestamp()
      const proposal: DocumentProposal = { id: crypto.randomUUID(), target: { instanceId: before.instanceId, documentId: before.documentId, epoch: before.epoch, revision: before.revision },
        before: before.document, after, operations, createdAt: timestamp(), summary: 'Apply suggested block changes' }
      return this.notes.applyDocumentProposal(proposal, () => !this.stopped && this.auth.canCreateThread(), true)
    }
    if (!suggestion || suggestion.decision) throw new Error('This suggestion has already been decided or is unavailable.')
    const editor = this.editor(), target = resolveCommentPassage(editor.prosemirrorState.doc, suggestion.passage)
    if (!target) throw new Error('The suggested passage changed. Post a new suggestion for the current text.')
    const state = editor.prosemirrorState.apply(editor.prosemirrorState.tr.setSelection(TextSelection.create(editor.prosemirrorState.doc, target.from, target.to)))
    const spans = textSelectionSpans(state)
    if (spans.length !== suggestion.replacements.length || spans.some((part, index) => part.text !== suggestion.passage.anchors[index]?.text))
      throw new Error('The suggested passage changed. Post a new suggestion for the current text.')
    const replacements = spans.map((span, index) => ({ id: span.id, text: suggestion.replacements[index]! }))
    const operations = selectionOperations({ current: before, state, spans }, replacements)
    const after = editDocument(before.document, operations)
    after.comments = captureCommentAnchors(selectionTransaction(state, spans, replacements).doc, after.comments)
    const accepted = after.comments![threadId]!.comments[commentId]!
    accepted.suggestion!.decision = { accepted: true, at: timestamp(), by: this.userId }; accepted.updatedAt = timestamp()
    const proposal: DocumentProposal = { id: crypto.randomUUID(), target: { instanceId: before.instanceId, documentId: before.documentId, epoch: before.epoch, revision: before.revision },
      before: before.document, after, operations, createdAt: timestamp(), summary: 'Apply suggested edit' }
    return this.notes.applyDocumentProposal(proposal, () => !this.stopped && this.auth.canCreateThread(), true)
  }
  async deleteComment({ threadId, commentId }: Parameters<ThreadStore['deleteComment']>[0]) {
    this.change(comments => { const value = this.comment(this.thread(comments, threadId), commentId); delete value.body; value.deletedAt = value.updatedAt = timestamp() })
  }
  async deleteThread({ threadId }: Parameters<ThreadStore['deleteThread']>[0]) { this.change(comments => { this.thread(comments, threadId).deletedAt = timestamp() }) }
  private resolve(threadId: string, resolved: boolean) { this.change(comments => { this.thread(comments, threadId).resolution = { resolved, at: timestamp(), by: this.userId } }) }
  async resolveThread({ threadId }: Parameters<ThreadStore['resolveThread']>[0]) { this.resolve(threadId, true) }
  async unresolveThread({ threadId }: Parameters<ThreadStore['unresolveThread']>[0]) { this.resolve(threadId, false) }
  async addReaction({ threadId, commentId, emoji }: Parameters<ThreadStore['addReaction']>[0]) {
    this.change(comments => { const value = this.comment(this.thread(comments, threadId), commentId); const users = value.reactions && Object.hasOwn(value.reactions, emoji) ? value.reactions[emoji] : {}; value.reactions = { ...value.reactions, [emoji]: { ...users, [this.userId]: timestamp() } } })
  }
  async deleteReaction({ threadId, commentId, emoji }: Parameters<ThreadStore['deleteReaction']>[0]) {
    this.change(comments => { const value = this.comment(this.thread(comments, threadId), commentId); if (value.reactions && Object.hasOwn(value.reactions, emoji)) delete value.reactions[emoji]![this.userId] })
  }
  getThread(threadId: string) { const value = this.threads.get(threadId); if (!value) throw new Error('This discussion is no longer available.'); return value }
  getThreads = () => this.threads
  subscribe = (listener: (threads: Map<string, ThreadData>) => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
}
