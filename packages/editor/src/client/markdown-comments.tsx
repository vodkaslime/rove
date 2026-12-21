import { useEditorMounted, useEditorPortal } from './editor-portal.js'
import { MarkdownSuggestionEditor } from './markdown-suggestion-editor.js'
import { MarkdownReusablePreview } from './reusable-preview.js'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BlockNoteView } from '@blocknote/mantine'
import { useCreateBlockNote, useEditorState } from '@blocknote/react'
import { en, zh } from '@blocknote/core/locales'
import { PlaceholderExtension } from '@blocknote/core/extensions'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { commentSchema } from './comment-schema.js'
import { commentBodyIssue, commentDraftTarget, removeUnsupportedCommentLinks } from '../shared/document-comment-drafts.js'
import { markdownSuggestionIssue, readMarkdownComments, resolveMarkdownPassage, type MarkdownCommentDraft, type MarkdownSuggestion } from '../shared/markdown-comments.js'
import type { DocumentBlock } from '../shared/document.js'
import type { EditorController, EditorSnapshot } from './controller.js'
import css from './document.module.css'

function RichComment({ body, language, theme, suggestion }: { body: DocumentBlock[]; language: string; theme: 'dark' | 'light'; suggestion?: boolean }) {
  const dictionary = language === 'zh' ? zh : en
  const editor = useCreateBlockNote({ schema: commentSchema, initialContent: body as never, trailingBlock: false, dictionary: { ...dictionary } })
  useLayoutEffect(() => {
    Object.assign(editor.dictionary, dictionary)
    editor.replaceExtension('placeholder', PlaceholderExtension({ placeholders: dictionary.placeholders }))
  }, [editor, dictionary])
  if (suggestion && editor.isEmpty) return null
  return <div className="bn-comment-editor"><BlockNoteView editor={editor} editable={false} theme={theme} slashMenu={false} sideMenu={false} formattingToolbar={false} linkToolbar={false} tableHandles={false} filePanel={false} /></div>
}
function Composer({ editor, draft, writable, canCompose, busy, language, theme, t, focus, run, report, submit, changed }: {
  editor: EditorController; draft: MarkdownCommentDraft; writable: boolean; canCompose: boolean; busy: boolean; language: string; theme: 'dark' | 'light'; t: Translate;
  focus: boolean; run(work: () => unknown): Promise<void>; report(error: unknown): void; submit(): Promise<void>; changed: string | undefined;
}) {
  const current = useRef(draft); current.current = draft
  const dictionary = useMemo(() => {
    const locale = language === 'zh' ? zh : en
    return { ...locale, placeholders: { ...locale.placeholders, emptyDocument: t('Write a comment…') } }
  }, [language, t])
  const rich = useCreateBlockNote({ schema: commentSchema, initialContent: draft.body as never, trailingBlock: false,
    dictionary })
  const [, refreshControls] = useState(0)
  const portalElements = useEditorPortal(rich), mounted = useEditorMounted(rich)
  useLayoutEffect(() => {
    // Localize the original editor and its placeholder extension without
    // replacing the private suggestion, comment selection or undo history.
    Object.assign(rich.dictionary, dictionary)
    rich.replaceExtension('placeholder', PlaceholderExtension({ placeholders: dictionary.placeholders }))
    refreshControls(value => value + 1)
  }, [rich, dictionary])
  const isEmpty = useEditorState({ editor: rich, selector: ({ editor }) => editor.isEmpty })
  const issue = commentBodyIssue(draft.body)
  const suggesting = draft.replacement !== undefined
  const replacementIssue = suggesting && markdownSuggestionIssue(draft.passage!, draft.replacement!)
  const canPost = !draft.attachments?.length && (!isEmpty || suggesting) && !issue && !replacementIssue && writable && !busy
  const replace = (replacement?: string) => {
    try { const next = { ...current.current }; if (replacement === undefined) { delete next.replacement; delete next.attachments } else next.replacement = replacement
      current.current = editor.keepMarkdownCommentDraft(next, current.current) } catch (error) { report(error) }
  }
  useLayoutEffect(() => { if (focus) rich.focus() }, [rich])
  return <section data-comment-composer className={css.commentComposer} aria-label={t(suggesting ? 'Suggest an edit' : draft.edit ? 'Edit comment' : draft.threadId ? 'Reply to discussion' : 'New comment')}
    onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); if (canPost) void submit() } }}>
    <strong>{t(suggesting ? 'Suggest an edit' : draft.edit ? 'Edit comment' : draft.threadId ? 'Reply to discussion' : 'New comment')}</strong>
    <p className={css.commentHint} role="status">{t(editor.getSnapshot().durable ? 'Comment draft saved on this device.' : 'Comment draft is not saved on this device. Keep Rove open.')}</p>
    {changed && <p className={css.commentHint} role="status">{t(changed as MessageKey, {} as never)}</p>}
    {issue && <p className={css.commentHint} role="status">{t(issue)}</p>}
    {replacementIssue && <p className={css.commentHint} role="status">{t(replacementIssue)}</p>}
    {draft.passage && <blockquote className={css.commentQuote}>{draft.passage.text}</blockquote>}
    {draft.passage && (suggesting ? <div className={css.commentSuggestion}>
      <p className={css.commentHint}>{t('Replace the selected Markdown source. Leave the replacement empty to suggest deleting it.')}</p>
      <MarkdownSuggestionEditor {...{ editor, draft, language, theme, t, report }} path={editor.getSnapshot().path} editable={canCompose && !busy} retained={next => { current.current = next }} />
      <button disabled={!canCompose || busy} onClick={() => replace()}>{t('Keep as comment only')}</button>
    </div> : <button disabled={!canCompose || busy} onClick={() => replace(draft.passage!.text)}>{t('Suggest changes to this passage')}</button>)}
    <div className="bn-comment-editor"><BlockNoteView className="rove-editor-ui" portalElements={portalElements} formattingToolbar={mounted} linkToolbar={mounted} editor={rich} editable={canCompose && !busy} theme={theme} slashMenu={false} sideMenu={false} tableHandles={false} filePanel={false}
      onChange={() => {
        try { current.current = editor.keepMarkdownCommentDraft({ ...current.current, body: structuredClone(rich.document) as DocumentBlock[] }, current.current) }
        catch (error) { report(error) }
      }} /></div>
    <div className={css.commentActions}>
      <button disabled={!canCompose || busy} onClick={() => void run(() => editor.retargetMarkdownComment(current.current))}>{t(draft.threadId ? 'Start a new discussion from selection' : 'Use current selection')}</button>
      {draft.edit && changed !== 'This discussion is unavailable. Select a passage to continue your draft as a new discussion.' && <button disabled={!canCompose || busy} onClick={() => void run(() => {
        const next = { ...current.current }; delete next.edit; editor.keepMarkdownCommentDraft(next, current.current)
      })}>{t('Continue as reply')}</button>}
      {issue === 'Comments support HTTP, HTTPS and email links. Change other links before posting.' && <button disabled={!canCompose || busy} onClick={() => rich.replaceBlocks(rich.document, removeUnsupportedCommentLinks(current.current.body) as never)}>{t('Keep unsupported links as text')}</button>}
      <button disabled={!canPost} onClick={() => void submit()}>{t(suggesting ? 'Post suggestion' : 'Post comment')}</button>
      <button disabled={busy} onClick={() => void run(() => editor.discardMarkdownCommentDraft(current.current))}>{t('Discard comment')}</button>
    </div>
  </section>
}
export function MarkdownComments({ editor, state, slot, language, theme, t, close, focus = false }: {
  editor: EditorController; state: EditorSnapshot; slot: number; language: string; theme: 'dark' | 'light'; t: Translate; close(): void; focus?: boolean;
}) {
  const data = useMemo(() => readMarkdownComments(state.text), [state.text])
  const draft = editor.markdownCommentDraft(state.documentId, slot)
  const otherDraft = editor.otherMarkdownCommentDraft(state.documentId, slot)
  const [filter, setFilter] = useState<'open' | 'all' | 'resolved'>('open'), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const canCompose = state.active && !state.reading && !state.busy, writable = canCompose && !state.error && !state.conflict && !data.warning
  const author = editor.documents?.commentAuthor
  const report = (error: unknown) => setError(error instanceof Error ? error.message : String(error))
  const run = async (work: () => unknown) => { if (busy) return; setBusy(true); setError(''); try { await work() } catch (error) { report(error) } finally { setBusy(false) } }
  const start = (threadId: string, edit?: MarkdownCommentDraft['edit']) => void run(() => editor.beginMarkdownComment(state.documentId, slot,
    { threadId, ...(edit ? { edit } : {}), body: edit?.body ?? [{ id: crypto.randomUUID(), type: 'paragraph', content: [] }] }))
  const target = draft && commentDraftTarget(draft, data.threads)
  const changed = target === 'missing-thread' ? 'This discussion is unavailable. Select a passage to continue your draft as a new discussion.'
    : target === 'deleted-comment' ? 'The original comment was deleted. Continue your draft as a reply or select a new passage.'
    : target === 'changed' ? 'The original comment has changed. Continue your draft as a reply or select a new passage.'
    : draft?.passage && !resolveMarkdownPassage(state.text, draft.passage, data) ? 'The selected passage changed. Select it again before commenting.' : undefined
  const sorted = Object.values(data.threads).filter(thread => !thread.deletedAt && (filter === 'all' || (filter === 'resolved') === !!thread.resolution?.resolved))
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id))
  const preview = (text: string) => editor.documents ? <SuggestionPreview {...{ editor, text, language, theme, t }} path={state.path} /> : <pre>{text}</pre>
  const suggested = (value: MarkdownSuggestion, threadId: string, commentId: string) => <section className={css.commentSuggestion} aria-label={t('Suggested edit')}>
    <strong>{t('Suggested edit')}</strong><div><small>{t('Before')}</small>{preview(value.passage.text)}<small>{t('After')}</small>{value.replacement ? preview(value.replacement) : <p>{t('Delete selected text')}</p>}</div>
    {value.decision ? <p role="status">{t(value.decision.accepted ? 'Suggestion accepted' : 'Suggestion rejected')}</p> : <>
      <p className={css.commentHint}>{t('This replaces Markdown source. Review its syntax before applying.')}</p>
      {!resolveMarkdownPassage(state.text, value.passage, data) && <p role="status">{t('The suggested passage changed. Post a new suggestion for the current text.')}</p>}
      <div className={css.commentActions}><button disabled={!writable || busy} onClick={() => void run(() => editor.decideMarkdownSuggestion(state.documentId, slot, threadId, commentId, value, false, author!))}>{t('Reject suggestion')}</button>
        <button disabled={!writable || busy || !resolveMarkdownPassage(state.text, value.passage, data)} onClick={() => void run(() => editor.decideMarkdownSuggestion(state.documentId, slot, threadId, commentId, value, true, author!))}>{t('Apply suggested edit')}</button></div>
    </>}
  </section>
  return <aside className={css.commentsPanel} data-structural={draft?.replacement !== undefined || sorted.some(thread => Object.values(thread.comments).some(comment => comment.suggestion))} aria-label={t('Document comments')}>
    <header><strong>{t('Document comments')}</strong><button aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <details className={css.commentHelp}><summary>{t('About discussions')}</summary><p>{t('Published discussions are stored in this Markdown file. Unposted drafts stay on this device.')}</p></details>
    {Object.values(data.threads).some(thread => !thread.deletedAt) && <label className={css.commentFilter}>{t('Show discussions')}<select aria-label={t('Show discussions')} value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
      <option value="open">{t('Open discussions')}</option><option value="resolved">{t('Resolved discussions')}</option><option value="all">{t('All discussions')}</option>
    </select></label>}
    {(error || data.warning) && <p role="alert" className={css.linkError}>{t((error || data.warning) as MessageKey, {} as never)}</p>}
    {!sorted.length && !draft && <p className={css.commentHint}>{t(Object.values(data.threads).some(thread => !thread.deletedAt) ? 'No discussions in this view.' : 'Select text and choose Add comment, or press Ctrl/⌘+Alt+M.')}</p>}
    {!draft && otherDraft && <button disabled={!canCompose || busy} onClick={() => void run(() => editor.continueMarkdownCommentDraft(otherDraft, slot))}>{t('Continue draft from other pane')}</button>}
    {draft && <Composer key={state.documentId + ':' + slot + ':' + (draft.edit?.id ?? draft.threadId ?? 'new')} {...{ editor, draft, writable, canCompose, busy, language, theme, t, run, report, changed }} focus={focus}
      submit={() => run(() => { if (!author) throw new Error('This discussion is no longer available.'); return editor.postMarkdownComment(draft, author) })} />}
    <div className={css.commentThreads}>{sorted.map(thread => <article key={thread.id} className={css.commentThread} data-thread-id={thread.id}>
      <button className={css.commentQuote} aria-label={t('Go to commented passage')} onClick={() => void run(() => { editor.revealMarkdownComment(state.documentId, slot, thread.id); close() })}>
        {thread.quote}<small>{!resolveMarkdownPassage(state.text, thread.passage, data) ? t('The referenced passage is no longer attached.') : thread.resolution?.resolved ? t('Resolved discussion') : ''}</small>
      </button>
      {Object.values(thread.comments).sort((a, b) => Number(b.id === thread.initialCommentId) - Number(a.id === thread.initialCommentId) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map(comment => <div key={comment.id} className={css.commentEntry} data-comment-id={comment.id}>
        <div className={css.commentAttribution}><span>{comment.userId === author ? t('You (local)') : t('Local author') + ' · ' + comment.userId.slice(0, 8)}</span><time dateTime={comment.createdAt} title={new Date(comment.createdAt).toLocaleString()}>{new Date(comment.createdAt).toLocaleDateString()}</time></div>
        {comment.deletedAt ? <p className={css.commentHint}>{t('Comment deleted')}</p> : <>
          <RichComment key={JSON.stringify(comment.body)} body={comment.body!} language={language} theme={theme} suggestion={!!comment.suggestion} />
          {comment.suggestion && suggested(comment.suggestion, thread.id, comment.id)}
          <div className={css.commentActions}><button disabled={!canCompose || busy} onClick={() => start(thread.id, { id: comment.id, updatedAt: comment.updatedAt, body: structuredClone(comment.body!) })}>{t('Edit comment')}</button>
            <button disabled={!writable || busy} onClick={() => void run(() => editor.changeMarkdownDiscussion(state.documentId, slot, thread.id, 'delete', author!, comment.id))}>{t('Delete comment')}</button></div>
        </>}
      </div>)}
      <div className={css.commentActions}><button disabled={!canCompose || busy} onClick={() => start(thread.id)}>{t('Reply to discussion')}</button>
        <button disabled={!writable || busy} onClick={() => void run(() => editor.changeMarkdownDiscussion(state.documentId, slot, thread.id, thread.resolution?.resolved ? 'reopen' : 'resolve', author!))}>{t(thread.resolution?.resolved ? 'Reopen discussion' : 'Resolve discussion')}</button></div>
    </article>)}</div>
  </aside>
}

function SuggestionPreview({ editor, text, path, language, theme, t }: { editor: EditorController; text: string; path: string; language: string; theme: 'dark' | 'light'; t: Translate }) {
  const record = useMemo(() => ({ path, text, version: 'suggestion', kind: 'fragment' as const, title: '' }), [path, text])
  return <MarkdownReusablePreview {...{ editor, record, language, theme, t }} notes={editor.documents!} preview={() => {}} />
}
