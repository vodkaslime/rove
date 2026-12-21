import { BlockNoteView } from '@blocknote/mantine'
import { useEditorMounted, useEditorPortal } from './editor-portal.js'
import { commentSchema } from './comment-schema.js'
import { useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { type BlockNoteEditor } from '@blocknote/core'
import { PlaceholderExtension } from '@blocknote/core/extensions'
import { en, zh } from '@blocknote/core/locales'
import { captureCommentPassage, resolveCommentPassage, commentPositions } from './document-comment-anchors.js'
import { CommentsExtension, type CommentData, type ThreadData } from '@blocknote/core/comments'
import { FormattingToolbar, FormattingToolbarController, getFormattingToolbarItems, useEditorState, useCreateBlockNote, useExtensionState } from '@blocknote/react'
import { TextSelection } from 'prosemirror-state'
import { commentBodyIssue, commentDraftTarget, removeUnsupportedCommentLinks, type DocumentCommentDraft } from '../shared/document-comment-drafts.js'
import { suggestionIssue, type DocumentSuggestion } from '../shared/document-comments.js'
import type { DocumentBlock } from '../shared/document.js'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { DocumentEditor } from './document-blocks.js'
import type { DocumentSession } from './documents.js'
import type { DocumentCommentStore } from './document-comment-store.js'
import { captureBlockSuggestion, blockSuggestionChanged, resolveBlockSuggestion, type DocumentBlockSuggestion } from '../shared/document-block-suggestions.js'
import { hasPendingAttachments } from '../shared/document-attachments.js'
import { DocumentSuggestionEditor } from './document-suggestion-editor.js'
import { SavedPreview } from './reusable-preview.js'
import { DocumentAppearance, DocumentMedia } from './document-context.js'
import css from './document.module.css'

function CommentEditor({ editor, editable, actions }: { editor: BlockNoteEditor<any, any, any>; editable: boolean; actions?: (state: { isEmpty: boolean }) => ReactNode }) {
  const portalElements = useEditorPortal(editor), appearance = useContext(DocumentAppearance)
  const mounted = useEditorMounted(editor)
  const isEmpty = useEditorState({ editor, selector: ({ editor }) => editor.isEmpty })
  return <><BlockNoteView className="bn-comment-editor rove-editor-ui" portalElements={portalElements} editor={editor} editable={editable} theme={appearance.theme}
    sideMenu={false} slashMenu={false} tableHandles={false} filePanel={false} formattingToolbar={false} linkToolbar={mounted}>
    {mounted && editable && <FormattingToolbarController formattingToolbar={CommentFormattingToolbar} />}
  </BlockNoteView>{actions?.({ isEmpty })}</>
}
// Match the upstream comment editor's inline controls, with its public portal API.
function CommentFormattingToolbar() {
  return <FormattingToolbar blockTypeSelectItems={[]}>{getFormattingToolbarItems([]).filter(item => item.key !== 'nestBlockButton' && item.key !== 'unnestBlockButton')}</FormattingToolbar>
}
function CommentBody({ value, dictionary }: { value: CommentData; dictionary: DocumentEditor['dictionary'] }) {
  const editor = useCreateBlockNote({ schema: commentSchema, initialContent: value.body, trailingBlock: false, dictionary })
  if ((value.metadata.suggestion || value.metadata.blockSuggestion) && editor.isEmpty) return null
  return <CommentEditor editor={editor} editable={false} />
}
type Composer = DocumentCommentDraft

/** Use upstream rich comment editors and native marks, while retaining Rove's
 * explicit failure state and captured-target checks around every mutation. */
interface DocumentCommentsProps {
  pendingBlocks?: string[]; consumeBlocks(): void; editor: DocumentEditor; notes: DocumentSession; documentId: string; epoch: number; slot: number; open: boolean; setOpen(value: boolean): void; language: string; t: Translate;
}
export function DocumentComments(props: DocumentCommentsProps) {
  const { editor } = props, extension = editor.getExtension(CommentsExtension)!, store = extension.threadStore
  const state = useExtensionState(CommentsExtension, { editor })
  const [retained, setRetained] = useState(false)
  useSyncExternalStore(props.notes.subscribe, props.notes.getSnapshot)
  const needed = props.open || !!props.pendingBlocks || state.pendingComment || !!state.selectedThreadId || !!props.notes.commentDraft(props.documentId, props.slot) || !!props.notes.otherCommentDraft(props.documentId, props.slot)
  useEffect(() => { if (needed) setRetained(true) }, [needed])
  // ProseMirror nodes are immutable. The default deep comparator calls their
  // toString(), walking the whole document even while this panel is closed.
  const content = useEditorState({ editor, selector: ({ editor }) => editor.prosemirrorState.doc, equalityFn: Object.is })
  useEffect(() => {
    if (!store.getThreads().size && !extension.store.state.threadPositions.size) return
    const positions = commentPositions(content), current = extension.store.state.threadPositions
    if (positions.size !== current.size || [...positions].some(([id, value]) => current.get(id)?.from !== value.from || current.get(id)?.to !== value.to))
      extension.store.setState(previous => ({ ...previous, threadPositions: positions }))
  }, [content, extension, store])
  useEffect(() => {
    const node = editor.domElement
    if (!node) return
    const key = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.altKey && event.key.toLowerCase() === 'm' && !event.isComposing) {
        event.preventDefault(); if (store.auth.canCreateThread()) extension.startPendingComment()
      }
    }
    node.addEventListener('keydown', key); return () => node.removeEventListener('keydown', key)
  }, [editor, extension, store])
  // Opening an ordinary note does not instantiate another rich editor. Once a
  // composer is used, hiding the panel retains its in-progress draft.
  return retained || needed ? <DocumentCommentsPanel {...props} /> : null
}
function DocumentCommentsPanel({ editor, notes, documentId, epoch, slot, open, setOpen, language, t, pendingBlocks, consumeBlocks }: DocumentCommentsProps) {
  const appearance = useContext(DocumentAppearance), media = useContext(DocumentMedia)
  const extension = editor.getExtension(CommentsExtension)!, store = extension.threadStore as DocumentCommentStore
  const threads = useSyncExternalStore(store.subscribe, store.getThreads)
  const state = useExtensionState(CommentsExtension, { editor })
  const session = useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  const writable = notes.canEditModuleBlock(documentId, epoch, slot)
  const accepting = writable && !session.documents[documentId]?.saving && !session.documents[documentId]?.uploading
  const canCompose = notes.canComposeCommentDraft(documentId, epoch, slot)
  const [filter, setFilter] = useState<'open' | 'all' | 'resolved'>('open')
  const [composer, setComposer] = useState<Composer | undefined>(() => notes.commentDraft(documentId, slot)), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const composerRef = useRef(composer); composerRef.current = composer
  const focusComposer = useRef(false)
  const focusDocument = useRef(false)
  const [container, setContainer] = useState<Element | null>(null)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => { setContainer(editor.domElement?.closest('[data-document-discussion-layout]') ?? null) }, [editor])
  const suppressDraftChange = useRef(false)
  const draft = useCreateBlockNote({ schema: commentSchema, initialContent: composer?.body as never, trailingBlock: false, dictionary: { ...editor.dictionary, placeholders: { ...editor.dictionary.placeholders, emptyDocument: t('Write a comment…') } } })
  useLayoutEffect(() => {
    // Settle initial focus before the next input can establish its own selection.
    // A deferred focus callback can otherwise collapse a just-selected replacement.
    if (!focusComposer.current || !open || !composer) return
    focusComposer.current = false; draft.focus()
  }, [open, composer, draft])
  useLayoutEffect(() => {
    if (open || !focusDocument.current) return
    focusDocument.current = false
    if (editor.domElement?.isConnected) editor.prosemirrorView.focus()
  }, [open, editor])
  useEffect(() => {
    const dictionary = language === 'zh' ? zh : en
    const placeholders = { ...dictionary.placeholders, emptyDocument: t('Write a comment…') }
    Object.assign(draft.dictionary, dictionary, { placeholders })
    draft.replaceExtension('placeholder', PlaceholderExtension({ placeholders }))
  }, [draft, language, t])
  const report = (error: unknown) => setError(t((error instanceof Error ? error.message : String(error)) as MessageKey, {} as never))
  const replaceComposer = (value: Composer | undefined) => {
    suppressDraftChange.current = true
    try { draft.replaceBlocks(draft.document, (value?.body ?? [{ type: 'paragraph', content: [] }]) as never) }
    finally { suppressDraftChange.current = false }
    composerRef.current = value; setComposer(value)
  }
  useEffect(() => draft.onChange(() => {
    if (suppressDraftChange.current || !composerRef.current) return
    const current = composerRef.current, body = structuredClone(draft.document) as DocumentBlock[]
    try {
      const next = notes.updateCommentDraftBody(current, body)
      composerRef.current = next; setComposer(next); setError('')
    } catch (error) { composerRef.current = { ...current, body }; setComposer(composerRef.current); report(error) }
  }), [draft, notes, documentId, epoch, slot])
  const start = (value: Omit<Composer, 'documentId' | 'slot' | 'body'> & { body?: DocumentBlock[] }) => {
    if (composerRef.current && (!draft.isEmpty || composerRef.current.replacements || composerRef.current.blockSuggestion)) { setOpen(true); setError(t('Finish or discard the current comment first.')); return false }
    try {
      const next = { ...value, documentId, slot, body: value.body ?? [{ id: crypto.randomUUID(), type: 'paragraph', content: [] }] }
      notes.keepCommentDraft(next, epoch); focusComposer.current = true; replaceComposer(next); setError(''); setOpen(true)
      return true
    } catch (error) { report(error); return false }
  }
  useLayoutEffect(() => {
    // Upload receipts are written by the original session owner. Observe their
    // private changes without replacing the explanatory editor or its selection.
    const next = notes.commentDraft(documentId, slot)
    if (next && next !== composerRef.current && next.body === composerRef.current?.body) {
      composerRef.current = next; setComposer(next)
    }
  }, [session, notes, documentId, slot])
  useEffect(() => {
    if (!pendingBlocks) return
    try { start({ blockSuggestion: captureBlockSuggestion(notes.readDocument(documentId).document, pendingBlocks) }) }
    catch (error) { report(error) }
    consumeBlocks()
  }, [pendingBlocks])
  useEffect(() => {
    if (!state.pendingComment) return
    const { doc, selection } = editor.prosemirrorState
    if (selection.empty || !doc.textBetween(selection.from, selection.to).trim()) { setOpen(true); setError(t('Select text before adding a comment.')) }
    else { try { start({ passage: captureCommentPassage(doc, selection.from, selection.to) }) } catch (error) { report(error) } }
    extension.stopPendingComment()
  }, [state.pendingComment])
  useEffect(() => { if (state.selectedThreadId) { setOpen(true); setFilter('all') } }, [state.selectedThreadId])
  useEffect(() => {
    if (!open || !state.selectedThreadId) return
    panel.current?.querySelector('[data-thread-id="' + CSS.escape(state.selectedThreadId) + '"]')?.scrollIntoView({ block: 'nearest' })
  }, [open, state.selectedThreadId])
  useEffect(() => {
    if (open && composer) panel.current?.querySelector('[data-comment-composer]')?.scrollIntoView({ block: 'nearest' })
  }, [open, !!composer, session.allDurable])
  const run = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true); setError('')
    try { await action() } catch (error) { setError(t((error instanceof Error ? error.message : String(error)) as MessageKey, {} as never)) }
    finally { setBusy(false) }
  }
  const submit = () => run(async () => {
    if (!composer || draft.isEmpty && !composer.replacements && !composer.blockSuggestion) return
    const issue = commentBodyIssue(composer.body); if (issue) throw new Error(issue)
    if (composer.replacements) { const issue = suggestionIssue(composer.passage!, composer.replacements); if (issue) throw new Error(issue) }
    if (composer.threadId) {
      if (composer.edit) {
        if (commentDraftTarget(composer, notes.document(documentId)?.current.document.comments) !== 'edit')
          throw new Error('This comment changed while you were editing. Your draft has been kept.')
        await store.updateComment({ threadId: composer.threadId, commentId: composer.edit.id, comment: { body: draft.document } })
      }
      else await store.addComment({ threadId: composer.threadId, comment: { body: draft.document } })
    } else if (composer.blockSuggestion) {
      const thread = await store.createBlockSuggestedThread(draft.document, composer.blockSuggestion)
      extension.selectThread(thread.id, false)
    } else {
      const state = editor.prosemirrorState
      const passage = composer.passage && resolveCommentPassage(state.doc, composer.passage)
      if (!passage) throw new Error('The selected passage changed. Select it again before commenting.')
      editor.prosemirrorView.dispatch(state.tr.setSelection(TextSelection.create(state.doc, passage.from, passage.to)))
      const thread = composer.replacements
        ? await store.createSuggestedThread(draft.document, { passage: composer.passage!, replacements: composer.replacements })
        : await store.createThread({ initialComment: { body: draft.document } })
      extension.selectThread(thread.id, false)
    }
    notes.discardCommentDraft(documentId, slot); replaceComposer(undefined)
  })
  const target = composer && commentDraftTarget(composer, session.documents[documentId]?.current.document.comments)
  const bodyIssue = composer && commentBodyIssue(composer.body)
  const blockIssue = composer?.blockSuggestion && (!blockSuggestionChanged(composer.blockSuggestion)
    ? 'Change the proposed blocks before posting a suggestion.' : hasPendingAttachments(composer.blockSuggestion.blocks)
      ? 'Finish importing suggested attachments before posting.' : !resolveBlockSuggestion(session.documents[documentId]!.current.document, composer.blockSuggestion)
        ? 'The suggested blocks changed. Post a new suggestion for the current content.' : undefined)
  const replacementIssue = composer?.replacements && suggestionIssue(composer.passage!, composer.replacements)
  const targetHint = target === 'missing-thread' ? 'This discussion is unavailable. Select a passage to continue your draft as a new discussion.'
    : target === 'deleted-comment' ? 'The original comment was deleted. Continue your draft as a reply or select a new passage.'
    : target === 'changed' ? 'The original comment has changed. Continue your draft as a reply or select a new passage.' : undefined
  const continueReply = () => {
    if (!composer?.threadId || target === 'missing-thread') return
    try {
      const next = { ...composer }; delete next.edit
      notes.keepCommentDraft(next, epoch, composer); composerRef.current = next; setComposer(next); setError('')
    } catch (error) { report(error) }
  }
  const retarget = () => {
    if (!composer) return
    try {
      const { doc, selection } = editor.prosemirrorState
      const passage = captureCommentPassage(doc, selection.from, selection.to)
      if (composer.replacements && composer.replacements.length !== passage.anchors.length) throw new Error('Select the same number of text passages to keep these replacements.')
      const next = { documentId, slot, body: composer.body, passage, ...(composer.replacements ? { replacements: composer.replacements } : {}) }
      notes.keepCommentDraft(next, epoch, composer); composerRef.current = next; setComposer(next); setError('')
    } catch (error) { report(error) }
  }
  const discard = () => { try { notes.discardCommentDraft(documentId, slot); replaceComposer(undefined); setError('') } catch (error) { report(error) } }
  const replaceSuggestion = (replacements?: string[]) => {
    if (!composer) return
    try { const next = notes.updateCommentDraftReplacements(composer, replacements); composerRef.current = next; setComposer(next); setError('') }
    catch (error) { report(error) }
  }
  const suggested = (value: DocumentSuggestion, threadId: string, commentId: string) => <section className={css.commentSuggestion} aria-label={t('Suggested edit')}>
    <strong>{t('Suggested edit')}</strong>
    {value.passage.anchors.map((anchor, index) => <div key={index}>
      <small>{t('Before')}</small><p>{anchor.text}</p><small>{t('After')}</small><p>{value.replacements[index] || t('Delete selected text')}</p>
    </div>)}
    {value.decision ? <p role="status">{t(value.decision.accepted ? 'Suggestion accepted' : 'Suggestion rejected')}</p>
      : <><p className={css.commentHint}>{t('Replacements keep formatting shared by the whole passage. Surrounding content stays unchanged.')}</p>
        {!resolveCommentPassage(editor.prosemirrorState.doc, value.passage) && <p role="status">{t('The suggested passage changed. Post a new suggestion for the current text.')}</p>}
        <div className={css.commentActions}><button disabled={!writable || busy} onClick={() => void run(() => store.rejectSuggestion(threadId, commentId))}>{t('Reject suggestion')}</button>
          <button disabled={!accepting || busy || !resolveCommentPassage(editor.prosemirrorState.doc, value.passage)} onClick={() => void run(async () => { await store.acceptSuggestion(threadId, commentId) })}>{t('Apply suggested edit')}</button></div></>}
  </section>
  const richPreview = (blocks: DocumentBlock[]) => <SavedPreview blocks={blocks} id={documentId} notes={notes} t={t} language={language} theme={appearance.theme} preview={path => media?.preview?.(path)} />
  const blockSuggested = (value: DocumentBlockSuggestion, threadId: string, commentId: string) => {
    const attached = resolveBlockSuggestion(session.documents[documentId]!.current.document, value)
    return <section className={css.commentSuggestion} aria-label={t('Suggested block changes')}>
      <strong>{t('Suggested block changes')}</strong>
      <details><summary>{t('Before')}</summary>{richPreview(value.before)}</details>
      <small>{t('After')}</small>{value.blocks.length ? richPreview(value.blocks) : <p>{t('Delete selected blocks')}</p>}
      {value.decision ? <p role="status">{t(value.decision.accepted ? 'Suggestion accepted' : 'Suggestion rejected')}</p>
        : <>{!attached && <p role="status">{t('The suggested blocks changed. Post a new suggestion for the current content.')}</p>}
          <div className={css.commentActions}><button disabled={!writable || busy} onClick={() => void run(() => store.rejectSuggestion(threadId, commentId))}>{t('Reject suggestion')}</button>
            <button disabled={!accepting || busy || !attached} onClick={() => void run(async () => { await store.acceptSuggestion(threadId, commentId) })}>{t('Apply suggested edit')}</button></div></>}
    </section>
  }
  const structural = (thread: ThreadData) => thread.comments.find(comment => comment.metadata.blockSuggestion)?.metadata.blockSuggestion as unknown as DocumentBlockSuggestion | undefined
  const structuralAnchor = (suggestion: DocumentBlockSuggestion) => (suggestion.decision?.accepted ? suggestion.blocks : suggestion.before).find(block => editor.getBlock(block.id))?.id
  const goToThread = (thread: ThreadData) => {
    const suggestion = structural(thread), id = suggestion && structuralAnchor(suggestion)
    extension.selectThread(thread.id, !suggestion)
    if (id) {
      const node = editor.domElement?.querySelector<HTMLElement>('[data-id="' + CSS.escape(id) + '"]')
      if (node) {
        const position = editor.prosemirrorView.posAtDOM(node, 0)
        editor.transact(tr => tr.setSelection(TextSelection.near(tr.doc.resolve(position))).setMeta('addToHistory', false))
        editor.focus(); node.scrollIntoView({ block: 'center' })
      }
    }
  }
  const sorted = [...threads.values()].filter(thread => filter === 'all' || (filter === 'resolved') === thread.resolved)
    .sort((a, b) => (state.threadPositions.get(a.id)?.from ?? Infinity) - (state.threadPositions.get(b.id)?.from ?? Infinity) || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
  const author = (comment: CommentData) => comment.userId === notes.commentAuthor ? t('You (local)') : t('Local author') + ' · ' + comment.userId.slice(0, 8)
  const threadActions = (thread: ThreadData) => <div className={css.commentActions}>
    <button disabled={!writable || busy} onClick={() => start({ threadId: thread.id })}>{t('Reply to discussion')}</button>
    <button disabled={!writable || busy} onClick={() => void run(() => thread.resolved ? store.unresolveThread({ threadId: thread.id }) : store.resolveThread({ threadId: thread.id }))}>{t(thread.resolved ? 'Reopen discussion' : 'Resolve discussion')}</button>
  </div>
  if (!container) return null
  return createPortal(<aside ref={panel} hidden={!open} className={css.commentsPanel} data-structural={!!composer?.blockSuggestion || sorted.some(thread => !!structural(thread))} aria-label={t('Document comments')}
    onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()} onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    <header><strong>{t('Document comments')}</strong><button aria-label={t('Close document panel')} onClick={() => { focusDocument.current = true; setOpen(false); extension.selectThread(undefined, false) }}>×</button></header>
    <details className={css.commentHelp}><summary>{t('About discussions')}</summary><p>{t('Discussions are saved with this local document.')}</p></details>
    {threads.size > 0 && <label className={css.commentFilter}>{t('Show discussions')}<select aria-label={t('Show discussions')} value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
      <option value="open">{t('Open discussions')}</option><option value="resolved">{t('Resolved discussions')}</option><option value="all">{t('All discussions')}</option>
    </select></label>}
    {error && <p role="alert" className={css.linkError}>{error}</p>}
    {!sorted.length && !composer && <p className={css.commentHint}>{t(threads.size > 0 ? 'No discussions in this view.' : 'Select text and choose Add comment, or press Ctrl/⌘+Alt+M.')}</p>}
    <div className={css.commentThreads}>{sorted.map(thread => <article key={thread.id} className={css.commentThread} data-thread-id={thread.id} data-selected={state.selectedThreadId === thread.id}>
      <button className={css.commentQuote} onClick={() => goToThread(thread)} aria-label={t('Go to commented passage')}>
        {thread.metadata.quote}<small>{!(structural(thread) ? structuralAnchor(structural(thread)!) : state.threadPositions.has(thread.id)) ? t('The referenced passage is no longer attached.') : thread.resolved ? t('Resolved discussion') : ''}</small>
      </button>
      {thread.comments.map(comment => <div key={comment.id} data-comment-id={comment.id} className={css.commentEntry}>
        <div className={css.commentAttribution}><span>{author(comment)}</span><time dateTime={comment.createdAt.toISOString()} title={comment.createdAt.toLocaleString()}>{comment.createdAt.toLocaleDateString()}</time></div>
        {comment.deletedAt ? <p className={css.commentHint}>{t('Comment deleted')}</p> : <>
          <CommentBody key={comment.id + JSON.stringify(comment.body)} value={comment} dictionary={editor.dictionary} />
          {comment.metadata.suggestion && suggested(comment.metadata.suggestion as unknown as DocumentSuggestion, thread.id, comment.id)}
          {comment.metadata.blockSuggestion && blockSuggested(comment.metadata.blockSuggestion as unknown as DocumentBlockSuggestion, thread.id, comment.id)}
          <div className={css.commentActions}><button disabled={!writable || busy} onClick={() => start({ threadId: thread.id, edit: { id: comment.id, updatedAt: comment.updatedAt.toISOString(), body: structuredClone(comment.body) as DocumentBlock[] }, body: structuredClone(comment.body) as DocumentBlock[] })}>{t('Edit comment')}</button>
            <button disabled={!writable || busy} onClick={() => void run(() => store.deleteComment({ threadId: thread.id, commentId: comment.id }))}>{t('Delete comment')}</button></div>
        </>}
      </div>)}
      {threadActions(thread)}
    </article>)}</div>
    {!composer && notes.otherCommentDraft(documentId, slot) && <button disabled={!writable || busy} onClick={() => {
      try { notes.continueOtherCommentDraft(documentId, slot, epoch); replaceComposer(notes.commentDraft(documentId, slot)); setError('') } catch (error) { report(error) }
    }}>{t('Continue draft from other pane')}</button>}
    {composer && <section data-comment-composer className={css.commentComposer} aria-label={t(composer.blockSuggestion ? 'Suggested block changes' : composer.replacements ? 'Suggest an edit' : composer.edit ? 'Edit comment' : composer.threadId ? 'Reply to discussion' : 'New comment')} onKeyDown={event => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); void submit() }
    }}><strong>{t(composer.blockSuggestion ? 'Suggested block changes' : composer.replacements ? 'Suggest an edit' : composer.edit ? 'Edit comment' : composer.threadId ? 'Reply to discussion' : 'New comment')}</strong>
      <p className={css.commentHint} role="status">{t(session.allDurable && notes.commentDraft(documentId, slot) === composer ? 'Comment draft saved on this device.' : 'Comment draft is not saved on this device. Keep Rove open.')}</p>
      {targetHint && <p className={css.commentHint} role="status">{t(targetHint)}</p>}
      {bodyIssue && <p className={css.commentHint} role="status">{t(bodyIssue)}</p>}
      {blockIssue && <p className={css.commentHint} role="status">{t(blockIssue)}</p>}
      {replacementIssue && <p className={css.commentHint} role="status">{t(replacementIssue)}</p>}
      {composer.passage && <blockquote className={css.commentQuote}>{composer.passage.quote}</blockquote>}
      {composer.passage && <>
        {composer.replacements ? <div className={css.commentSuggestion}>
          <p className={css.commentHint}>{t('Replace each selected text passage. Leave a replacement empty to suggest deleting it.')}</p>
          {composer.replacements.map((value, index) => <label key={index}>{t('Replacement text {index}', { index: index + 1 })}<textarea aria-label={t('Replacement text {index}', { index: index + 1 })} value={value} disabled={!canCompose || busy} onChange={event => {
            const next = [...composer.replacements!]; next[index] = event.target.value; replaceSuggestion(next)
          }} /></label>)}
          <button disabled={!canCompose || busy} onClick={() => replaceSuggestion()}>{t('Keep as comment only')}</button>
        </div> : <button disabled={!canCompose || busy} onClick={() => replaceSuggestion(composer.passage!.anchors.map(anchor => anchor.text))}>{t('Suggest changes to this passage')}</button>}
      </>}
      {composer.blockSuggestion && <DocumentSuggestionEditor value={composer} notes={notes} epoch={epoch} language={language} editable={canCompose && !busy && !session.documents[documentId]?.uploading} t={t} report={report} />}
      <CommentEditor editor={draft} editable={canCompose && !busy} actions={({ isEmpty }) => <div className={css.commentActions}>
        {!composer.blockSuggestion && <button disabled={!writable || busy} onClick={retarget}>{t(composer.threadId ? 'Start a new discussion from selection' : 'Use current selection')}</button>}
        {composer.edit && target !== 'missing-thread' && <button disabled={!writable || busy} onClick={continueReply}>{t('Continue as reply')}</button>}
        {bodyIssue === 'Comments support HTTP, HTTPS and email links. Change other links before posting.' && <button disabled={!canCompose || busy} onClick={() => {
          try { draft.replaceBlocks(draft.document, removeUnsupportedCommentLinks(composer.body) as never) } catch (error) { report(error) }
        }}>{t('Keep unsupported links as text')}</button>}
        <button disabled={isEmpty && !composer.replacements && !composer.blockSuggestion || !!bodyIssue || !!replacementIssue || !!blockIssue || !writable || busy} onClick={() => void submit()}>{t(composer.replacements || composer.blockSuggestion ? 'Post suggestion' : 'Post comment')}</button><button disabled={busy} onClick={discard}>{t('Discard comment')}</button>
      </div>} />
    </section>}
  </aside>, container)
}
