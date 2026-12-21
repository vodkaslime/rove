import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Compartment, EditorState, StateEffect, Text, Transaction, type Extension, type TransactionSpec } from '@codemirror/state'
import { EditorView, drawSelection, keymap, placeholder, repositionTooltips } from '@codemirror/view'
import { autocompletion } from '@codemirror/autocomplete'
import { blockMenuMessages, markdownBlockCompletion, markdownCompletionTheme } from './markdown-block-menu.js'
import { defaultKeymap, history, historyKeymap, isolateHistory, redo, undo } from '@codemirror/commands'
import { syntaxHighlighting, syntaxTree } from '@codemirror/language'
import type { Translate, MessageKey } from '@rove/runtime/i18n'
import type { MarkdownCommentDraft } from '../shared/markdown-comments.js'
import { editorHighlights, type EditorController } from './controller.js'
import { languageSupport } from './languages.js'
import { createLiveMarkdown } from './markdown-live.js'
import { sourcePhrases } from './source-phrases.js'
import { useMarkdownPdfViews } from './markdown-pdf-views.js'
import { markdownFormatTransaction, type MarkdownFormat } from './markdown-format.js'
import { formatMessages, markdownFormatToolbar } from './markdown-format-toolbar.js'
import { markdownLinkTarget, markdownLinkTransaction, type MarkdownLinkTarget } from './markdown-link-edit.js'
import { MarkdownLinkFields } from './markdown-link-fields.js'
import { MarkdownLinkPicker } from './markdown-link-picker.js'
import { MarkdownEmbedForm } from './markdown-embed-form.js'
import { MarkdownImageForm } from './markdown-image-form.js'
import { WebImageDialog } from './web-image.js'
import { markdownImageTarget, markdownImageEdit, markdownImageAttachment, resizedMarkdownImage, type MarkdownImageTarget } from './markdown-image-edit.js'
import { markdownEmbedTarget, markdownEmbedEdit, type MarkdownEmbedTarget } from './markdown-embed-edit.js'
import { useMarkdownReferenceViews } from './markdown-reference-views.js'
import { tableMessages, focusMarkdownTable, markdownTableEditing } from './markdown-tables.js'
import { fileText, normalizedSource, replaceRawSource, sourceText } from './source-text.js'
import { changeSourceAttachment, sourceAttachments } from './source-attachments.js'
import { validSourceReplacement, type SourceReplacement } from '../shared/source-attachments.js'
import { MarkdownWebForm, useMarkdownWebViews } from './markdown-web.js'
import { markdownWebPresentation } from './markdown-web-presentation.js'
import { markdownWebTarget, type MarkdownWebTarget } from '../shared/markdown-web.js'
import { ReusableContentPicker } from './reusable-picker.js'
import { markdownFragmentEdit, markdownWebEdit } from './markdown-content-insertion.js'
import { prepareMarkdownClipboard } from './markdown-clipboard.js'

import { collectSourceAttachments, emptyAttachmentReferences } from './attachment-owners.js'
import css from './document.module.css'

type ContentTarget = { view: EditorView; state: EditorState; draft: MarkdownCommentDraft } & (
  { kind: 'web'; target: MarkdownWebTarget } | { kind: 'fragment'; replace: SourceReplacement } | { kind: 'embed'; target: MarkdownEmbedTarget } | { kind: 'image'; target: MarkdownImageTarget } | { kind: 'web-image' }
)


/** The private source editor reuses the maintained live widgets and draft owner.
 * It never mounts primary-pane commands or writes the underlying Markdown file. */
export function MarkdownSuggestionEditor({ editor, draft, path, editable, language, theme, t, retained, report }: {
  editor: EditorController; draft: MarkdownCommentDraft; path: string; editable: boolean; language: string;
  theme: 'dark' | 'light'; t: Translate; retained(draft: MarkdownCommentDraft): void; report(error: unknown): void;
}) {
  const host = useRef<HTMLDivElement>(null), view = useRef<EditorView>(undefined), latest = useRef({ draft, editable, t, retained, report })
  latest.current = { draft, editable, t, retained, report }
  const liveMarkdown = useMemo(() => createLiveMarkdown(), [])
  const [preparingPaste, setPreparingPaste] = useState(false)
  const configuration = useRef(new Compartment()), syncing = useRef(false), [mode, setMode] = useState<'live' | 'source'>('live')
  const [link, setLink] = useState<{ view: EditorView; draft: MarkdownCommentDraft; state: EditorState; target: MarkdownLinkTarget; label: string; href: string; wiki: boolean }>()
  const [linkError, setLinkError] = useState('')
  const [choosingLink, setChoosingLink] = useState(false), linkAddress = useRef<HTMLInputElement>(null)
  const openLink = (view: EditorView, blankLabel = false) => { try {
    const target = markdownLinkTarget(view.state)
    setLinkError(''); setChoosingLink(false); setLink({ view, draft: latest.current.draft, state: view.state, target, label: blankLabel ? '' : target.label, href: target.href, wiki: target.wiki })
  } catch (error) { latest.current.report(error) } }
  const file = useRef<HTMLInputElement>(null), picker = useRef<{ draft: MarkdownCommentDraft; at: number; retry?: string; replace?: SourceReplacement }>(undefined)
  const [content, setContent] = useState<ContentTarget>()
  const { render: renderWeb, portals: webPortals } = useMarkdownWebViews(t)
  const { render: renderPdf, portals: pdfPortals } = useMarkdownPdfViews(editor.documents, t)
  const { render: renderReference, portals: referencePortals } = useMarkdownReferenceViews({ editor, notes: editor.documents, t, language, theme,
    preview: path => editor.previewResource(path), follow: input => { void editor.followReferenceLink(input, latest.current.draft) } })
  const openEmbed = (origin: EditorView, at?: number, replace?: SourceReplacement) => {
    if (origin !== view.current || !latest.current.editable || origin.state.readOnly || !editor.documents) return
    try { setContent({ kind: 'embed', view: origin, state: origin.state, draft: latest.current.draft, target: markdownEmbedTarget(origin.state, at, replace) }) }
    catch (error) { latest.current.report(error) }
  }
  const webPresentation = useMemo(() => markdownWebPresentation(renderWeb, (origin, at) => {
    if (origin !== view.current || !latest.current.editable || origin.state.readOnly || !editor.documents) return
    try {
      setContent({ kind: 'web', view: origin, state: origin.state, draft: latest.current.draft,
        target: markdownWebTarget(origin.state.doc.toString(), at, at) })
    } catch (error) { latest.current.report(error) }
  }), [editor, renderWeb])
  const requireContent = (captured: ContentTarget) => {
    const target = view.current
    if (!target || target !== captured.view || target.state.doc !== captured.state.doc || !target.state.selection.eq(captured.state.selection)
      || !latest.current.editable || target.state.readOnly || latest.current.draft !== captured.draft
      || editor.markdownCommentDraft(captured.draft.documentId, captured.draft.slot) !== captured.draft)
      throw new Error(captured.kind === 'web' ? 'The link card changed. Open it again before applying changes.' : captured.kind === 'embed' ? 'The embedded reference changed. Open it again before applying changes.' : captured.kind === 'image' ? 'The image changed. Close this panel and open it again.' : captured.kind === 'web-image' ? 'The document changed. Preview the edit again.' : 'The insertion document changed. Open the fragment picker again.')
    return target
  }
  const applyPrivate = (target: EditorView, spec: TransactionSpec, rememberSelection = false) => {
    const transaction = target.state.update(spec), text = fileText(transaction.state)
    if (text.length > 65536 || text.includes('\0')) throw new Error('Markdown suggestions support up to 65,536 replacement characters without null bytes.')
    target.dispatch(transaction)
    // Draft validation may refuse a transaction (limits, pane ownership or a
    // changed draft). Keep the form open instead of reporting a false success.
    if (target.state !== transaction.state) throw new Error('The document changed. Preview the edit again.')
    if (rememberSelection && spec.selection) target.dispatch({ selection: spec.selection, userEvent: 'select' })
  }
  const pendingFocus = useRef<ContentTarget>(undefined)
  const closeContent = () => { pendingFocus.current = content; setContent(undefined) }
  useLayoutEffect(() => {
    if (content || !pendingFocus.current) return
    const captured = pendingFocus.current, target = view.current; pendingFocus.current = undefined
    if (target === captured.view && target.state.doc === captured.state.doc && latest.current.draft === captured.draft)
      target.dispatch({ selection: captured.state.selection, userEvent: 'select' })
    target?.focus()
  }, [content])
  const commit = (next: MarkdownCommentDraft) => { latest.current.draft = next; latest.current.retained(next) }
  const format = (kind: MarkdownFormat, target: EditorView) => {
    const transaction = markdownFormatTransaction(target.state, kind)
    if (transaction) target.dispatch(transaction)
    return true
  }
  const insert = (text: string, block = false) => {
    const target = view.current
    if (!target || target.state.readOnly) return
    const { from, to } = target.state.selection.main, source = target.state.doc.toString()
    const value = (block && from && source[from - 1] !== '\n' ? '\n\n' : '') + text + (block ? '\n\n' : '')
    target.dispatch({ changes: { from, to, insert: Text.of(value.split('\n')) }, selection: { anchor: from + value.length }, annotations: isolateHistory.of('full'), userEvent: 'input' }); target.focus()
  }
  const attach = (files: readonly File[], at = view.current?.state.selection.main.head ?? 0) => {
    if (!latest.current.editable || !files.length) return
    try { commit(editor.attachMarkdownCommentFiles(files, latest.current.draft, at)) } catch (error) { latest.current.report(error) }
  }
  const completion = useMemo(() => autocompletion({ override: [markdownBlockCompletion(key => latest.current.t(key as MessageKey, {} as never), {
    available: (action, origin) => origin === view.current && latest.current.editable && !origin.state.readOnly
      && (action === 'attachments' || action === 'link' || !!editor.documents),
    run: (action, origin, replace) => {
      if (origin !== view.current || !latest.current.editable || origin.state.readOnly
        || !validSourceReplacement(replace, origin.state.doc.length) || origin.state.doc.sliceString(replace.from, replace.to) !== replace.text) return
      origin.dispatch({ selection: { anchor: action === 'attachments' ? replace.to : replace.from, head: replace.to }, userEvent: 'select' })
      if (action === 'attachments') choose(undefined, replace)
      else if (action === 'link') openLink(origin, true)
      else if (action === 'web') setContent({ kind: 'web', view: origin, state: origin.state, draft: latest.current.draft,
        target: { from: replace.from, to: replace.to, existing: false, details: { href: '', title: '', description: '', siteName: '', display: 'bookmark' } } })
      else if (action === 'embed') openEmbed(origin, undefined, replace)
      else setContent({ kind: 'fragment', view: origin, state: origin.state, draft: latest.current.draft, replace })
    },
  })], icons: false, interactionDelay: 0 }), [editor])
  useLayoutEffect(() => {
    const initial = latest.current.draft
    let live = true, pasteGeneration = 0, plainPaste = false
    const extensions: Extension = [
      sourceText(initial.replacement!), sourceAttachments.init(() => initial.attachments ?? []), history(), drawSelection(), EditorView.incrementalPhrases.of(true),
      languageSupport(path, 'markdown'), syntaxHighlighting(editorHighlights), EditorView.lineWrapping, configuration.current.of([]),
      markdownFormatToolbar(format, state => !state.readOnly, openLink),
      keymap.of([{ key: 'Mod-k', run: view => { openLink(view); return true } }, { key: 'Mod-b', run: view => format('bold', view) }, { key: 'Mod-i', run: view => format('italic', view) },
        { key: 'Mod-e', run: view => format('code', view) }, { key: 'Mod-Shift-x', run: view => format('strike', view) },
        { key: 'Mod-s', run: () => true }, ...defaultKeymap, ...historyKeymap]),
      EditorView.domEventHandlers({ keydown: event => { plainPaste = (event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'v'; return false },
      keyup: () => { plainPaste = false; return false }, paste: (event, origin) => {
        const generation = ++pasteGeneration
        setPreparingPaste(false)
        const data = event.clipboardData, html = data?.getData('text/html'), captured = latest.current.draft, state = origin.state
        let code = false
        for (let node = syntaxTree(state).resolveInner(state.selection.main.from, -1); node; node = node.parent!)
          if (['FencedCode', 'CodeBlock', 'InlineCode'].includes(node.name) && state.selection.main.to <= node.to) { code = true; break }
        if (html && !plainPaste && !code && !data?.types.some(type => ['vscode-editor-data', 'text/markdown'].includes(type)) && editor.documents && !state.readOnly && latest.current.editable) {
          event.preventDefault()
          latest.current.report('')
          const check = () => {
            if (!live || generation !== pasteGeneration || view.current !== origin) throw new DOMException('Clipboard preparation cancelled.', 'AbortError')
            if (!latest.current.editable || origin.state.readOnly || origin.state.doc !== state.doc || !origin.state.selection.eq(state.selection)
              || latest.current.draft !== captured || editor.markdownCommentDraft(captured.documentId, captured.slot) !== captured)
              throw new Error('The document or insertion point changed. Paste again at the new position.')
          }
          setPreparingPaste(true)
          void prepareMarkdownClipboard(html, editor.documents, path, check, text => {
            applyPrivate(origin, markdownFragmentEdit(origin.state, state.selection.main.from, state.selection.main.to, text), true)
          }).catch(error => {
            if (live && generation === pasteGeneration && !(error instanceof DOMException && error.name === 'AbortError')) latest.current.report(error)
          }).finally(() => { if (live && generation === pasteGeneration) setPreparingPaste(false) })
          return true
        }
        if (!event.clipboardData?.files.length || origin.state.readOnly) return false
        event.preventDefault(); attach([...event.clipboardData.files]); return true
      }, drop: (event, view) => {
        if (!event.dataTransfer?.files.length || view.state.readOnly) return false
        event.preventDefault(); attach([...event.dataTransfer.files], view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head); return true
      }, dragover: event => { if (!latest.current.editable || !event.dataTransfer?.types.includes('Files')) return false; event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; return true } }),
      EditorState.transactionFilter.of(transaction => transaction.docChanged && transaction.startState.readOnly ? [] : transaction),
      EditorView.theme({ '&': { color: 'var(--dsw-alias-label-primary)', backgroundColor: 'transparent' },
        '.cm-scroller': { maxHeight: '440px', overflow: 'auto' }, '.cm-content': { minHeight: '100px', padding: '12px', fontSize: '13px' },
        '&.cm-focused': { outline: 'none' }, '.cm-cursor': { borderLeftColor: 'currentColor' },
        '.cm-selectionBackground': { background: 'color-mix(in srgb, var(--dsw-alias-label-primary) 16%, transparent) !important' },
      }),
    ]
    const saved = editor.markdownSuggestionState(initial)
    const state = saved ? saved.update({ effects: StateEffect.reconfigure.of(extensions), filter: false }).state
      : EditorState.create({ doc: normalizedSource(initial.replacement!), extensions })
    const target = new EditorView({ parent: host.current!, state, dispatchTransactions: transactions => {
      const next = transactions.at(-1)!.state
      if (!syncing.current && transactions.some(transaction => transaction.docChanged)) {
        try {
          commit(editor.keepMarkdownCommentDraft({ ...latest.current.draft, replacement: fileText(next), attachments: [...next.field(sourceAttachments)] }, latest.current.draft))
        } catch (error) { latest.current.report(error); return }
      }
      target.update(transactions)
    } })
    view.current = target
    const release = editor.documents?.retainAttachmentOwner(() => {
      const result = emptyAttachmentReferences()
      try {
        let inspected = 0, steps = 0
        const add = (state: EditorState) => { const text = fileText(state); inspected += text.length; if (inspected > 16 * 1024 * 1024 || ++steps > 2000) throw new Error('limit'); collectSourceAttachments(result, path, text, 'session') }
        add(target.state)
        for (const command of [undo, redo]) {
          let state = target.state.update({ effects: configuration.current.reconfigure([]), filter: false }).state
          while (command({ state, dispatch: transaction => { state = transaction.state } })) add(state)
        }
      } catch { result.errors.push({ path, message: 'Some editing-session attachments could not be inspected.' }) }
      return result
    })
    return () => {
      live = false; pasteGeneration++
      const owner = latest.current.draft
      if (owner.documentId === initial.documentId && owner.slot === initial.slot) editor.retainMarkdownSuggestionState(owner, target.state)
      release?.(); view.current = undefined; target.destroy()
    }
  }, [editor, draft.documentId, draft.slot, path])
  useLayoutEffect(() => {
    const target = view.current!
    // Equal dictionaries avoid unnecessary control updates on appearance changes.
    const translated = { ...sourcePhrases(t), ...Object.fromEntries([...formatMessages, ...tableMessages, ...blockMenuMessages].map(key => [key, t(key, {} as never)])) }
    const previous = target.state.facet(EditorState.phrases)[0]
    const phrases = previous && Object.keys(previous).length === Object.keys(translated).length
      && Object.keys(translated).every(key => previous[key] === translated[key]) ? previous : translated
    target.dispatch({ effects: configuration.current.reconfigure([
      EditorState.readOnly.of(!editable), EditorView.editable.of(editable), EditorState.phrases.of(phrases),
      editable ? placeholder(t('Type / on an empty line to insert a block.')) : [], markdownCompletionTheme,
      completion,
      EditorView.contentAttributes.of({ 'aria-label': t('Markdown replacement'), 'aria-multiline': 'true', role: 'textbox' }),
      mode === 'source' ? [] : [liveMarkdown({ path, fontFamily: 'system-ui, sans-serif', fontSize: 13, lineHeight: 1.6, width: 850, attachFiles: (files, _view, at) => attach(files, at),
        editImage: (origin, resource) => {
          if (origin !== view.current || !latest.current.editable || origin.state.readOnly) return
          try { setContent({ kind: 'image', view: origin, state: origin.state, draft: latest.current.draft, target: markdownImageTarget(origin.state, path, resource.from) }) } catch (error) { latest.current.report(error) }
        },
        resizeImage: (origin, resource, width, expected) => {
          if (origin !== view.current || !latest.current.editable || origin.state.readOnly || origin.state.doc !== expected.doc || !origin.state.selection.eq(expected.selection)) return
          try { applyPrivate(origin, markdownImageEdit(origin.state, markdownImageTarget(origin.state, path, resource.from), resizedMarkdownImage(resource, width))) } catch (error) { latest.current.report(error) }
        },
        editLink: openLink, followLink: at => { void editor.followMarkdownSuggestionLink(latest.current.draft, at) },
        reference: editor.documents ? renderReference : undefined, followReference: at => { void editor.followMarkdownSuggestionLink(latest.current.draft, at) }, editReference: openEmbed,
        preview: path => editor.previewResource(path), text: key => t(key, {} as never), technical: { theme, text: key => t(key, {} as never) }, resource: (path, refresh) => editor.acquireResource(path, refresh), pdf: renderPdf }), webPresentation],
    ]) })
    // Localized discussion text can move this editor without changing its size.
    // Ask the original tooltip owner to measure after React commits that layout.
    repositionTooltips(target)
  }, [editor, editable, language, theme, mode, path, webPresentation, completion, renderPdf, renderReference])
  useLayoutEffect(() => {
    const target = view.current!, before = target.state.doc.toString(), after = normalizedSource(draft.replacement!)
    const effects = [...target.state.field(sourceAttachments).map(item => changeSourceAttachment.of({ id: item.id })),
      ...(draft.attachments ?? []).map(item => changeSourceAttachment.of({ id: item.id, value: item }))]
    let from = 0, oldEnd = before.length, end = after.length
    while (from < oldEnd && from < end && before[from] === after[from]) from++
    while (oldEnd > from && end > from && before[oldEnd - 1] === after[end - 1]) { oldEnd--; end-- }
    const changes = { from, to: oldEnd, insert: Text.of(after.slice(from, end).split('\n')) }, selected = target.state.selection
    // Follow completed imports only while this draft's caret still owns their
    // insertion point. Moving elsewhere never pulls the user back to media.
    const follow = before !== after && !markdownTableEditing(target.state) && selected.ranges.length === 1 && selected.main.empty && target.state.field(sourceAttachments)
      .some(item => item.at === selected.main.head && !(draft.attachments ?? []).some(next => next.id === item.id))
    syncing.current = true
    try { target.dispatch({ ...(before === after ? { annotations: Transaction.addToHistory.of(false) } : { changes,
      ...(follow ? { selection: { anchor: target.state.changes(changes).mapPos(selected.main.head, 1) } } : {}), annotations: isolateHistory.of('full') }),
      effects: [...effects, replaceRawSource.of(draft.replacement!)], filter: false }) } finally { syncing.current = false }
  }, [draft.replacement, draft.attachments])
  useLayoutEffect(() => {
    const input = file.current!, cancel = () => { picker.current = undefined }
    input.addEventListener('cancel', cancel)
    return () => input.removeEventListener('cancel', cancel)
  }, [])
  const choose = (id?: string, replace?: SourceReplacement) => { picker.current = { draft: latest.current.draft, at: view.current!.state.selection.main.head, retry: id, replace }; file.current!.multiple = !id; file.current!.click() }
  const closeLink = () => {
    const origin = link?.view; setLink(undefined); setLinkError(''); setChoosingLink(false)
    requestAnimationFrame(() => { if (origin && origin === view.current && !focusMarkdownTable(origin)) origin.focus() })
  }
  const applyLink = (remove = false) => {
    if (!link) return
    try {
      const target = view.current
      if (!target || target !== link.view || target.state.doc !== link.state.doc || !target.state.selection.eq(link.state.selection)
        || !latest.current.editable || latest.current.draft !== link.draft
        || editor.markdownCommentDraft(link.draft.documentId, link.draft.slot) !== link.draft)
        throw new Error('The document changed. Preview the edit again.')
      applyPrivate(target, markdownLinkTransaction(target.state, link.target, { ...link, remove })); closeLink()
    } catch (error) { setLinkError(error instanceof Error ? error.message : String(error)) }
  }
  return <div className={css.markdownSuggestionEditor} data-markdown-suggestion-editor onKeyDownCapture={event => {
    // Match the original source pane's case-independent history shortcuts.
    // CodeMirror otherwise treats a lowercase shifted `z` as an unshifted key.
    // Visual cells keep their own focus-restoring route to this same history.
    const target = event.target as Element
    if (!view.current || event.nativeEvent.isComposing || event.altKey || !(event.metaKey || event.ctrlKey)
      || !['z', 'y'].includes(event.key.toLowerCase()) || !target.closest('.cm-content') || target.closest('[data-markdown-table]')) return
    event.preventDefault(); event.stopPropagation()
    if (!view.current.state.readOnly) (event.shiftKey || event.key.toLowerCase() === 'y' ? redo : undo)(view.current)
  }}>
    <div className={css.commentActions}>
      <select aria-label={t('Suggested Markdown view')} value={mode} onChange={event => setMode(event.target.value as typeof mode)}>
        <option value="live">{t('Live Markdown')}</option><option value="source">{t('Markdown source')}</option>
      </select>
      <button disabled={!editable} onClick={() => insert('|   |   |\n| --- | --- |\n|   |   |', true)}>{t('Insert table')}</button>
      <button disabled={!editable} onClick={() => choose()}>{t('Insert attachments')}</button>
      {editor.documents && <button disabled={!editable} onClick={() => { const origin = view.current; if (origin) setContent({ kind: 'web-image', view: origin, state: origin.state, draft: latest.current.draft }) }}>{t('Insert image from URL')}</button>}
    </div>
    {link && <form className={css.suggestionLink} aria-label={t(link.target.existing ? 'Edit link' : 'Insert link')}
      onSubmit={event => { event.preventDefault(); if (!choosingLink) applyLink() }}
      onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); closeLink() } }}>
      <MarkdownLinkFields t={t} value={link} disabled={!editable} address={linkAddress} autoFocus change={value => { setLink({ ...link, label: value.label, href: value.href, wiki: value.wiki === true }); setLinkError('') }} />
      <MarkdownLinkPicker editor={editor} from={path} t={t} open={choosingLink} setOpen={setChoosingLink} disabled={!editable}
        focusAddress={() => linkAddress.current?.focus()} choose={value => { setLink({ ...link, href: value.href, wiki: false, label: link.label.trim() ? link.label : value.label }); setLinkError('') }} />
      {linkError && <p role="alert">{t(linkError as MessageKey, {} as never)}</p>}
      <div className={css.commentActions}>
        {link.target.existing && <button disabled={!editable} type="button" onClick={() => applyLink(true)}>{t('Remove link')}</button>}
        <button type="button" onClick={closeLink}>{t('Cancel')}</button>
        <button disabled={!editable || choosingLink || !link.href.trim()} type="submit">{t('Apply link')}</button>
      </div>
    </form>}
    {content?.kind === 'web' && editor.documents && <MarkdownWebForm notes={editor.documents} t={t} close={closeContent}
      target={content.target}
      apply={value => { const target = requireContent(content); applyPrivate(target, markdownWebEdit(target.state, content.target, value), true) }} />}
    {content?.kind === 'embed' && editor.documents && <MarkdownEmbedForm editor={editor} path={path} target={content.target} t={t} close={closeContent}
      apply={value => { const target = requireContent(content); applyPrivate(target, markdownEmbedEdit(target.state, content.target, value), true) }} />}
    {content?.kind === 'image' && <MarkdownImageForm editor={editor} target={content.target} t={t} close={closeContent}
      apply={(value, file) => {
        const target = requireContent(content)
        if (file) {
          const replacement = markdownImageAttachment(target.state, content.target, value)
          commit(editor.attachMarkdownCommentFiles([file], content.draft, replacement.replace.to, replacement.replace, replacement.image))
        } else applyPrivate(target, markdownImageEdit(target.state, content.target, value))
      }} />}
    {content?.kind === 'web-image' && editor.documents && <WebImageDialog notes={editor.documents} t={t} close={closeContent}
      apply={file => { const target = requireContent(content); commit(editor.attachMarkdownCommentFiles([file], content.draft, target.state.selection.main.head)) }} />}
    {content?.kind === 'fragment' && editor.documents && <ReusableContentPicker editor={editor} notes={editor.documents} t={t} language={language} theme={theme}
      preview={path => editor.previewResource(path)} kind="fragment" destination={{ format: 'markdown' }} close={closeContent}
      fragmentDestination={{ path, check: () => { requireContent(content) }, insert: async (text, validate) => {
        requireContent(content); await validate()
        const target = requireContent(content); applyPrivate(target, markdownFragmentEdit(target.state, content.replace.from, content.replace.to, text), true)
      } }} />}
    {preparingPaste && <p role="status">{t('Preparing pasted content…')}</p>}
    <div ref={host} />
    {webPortals}
    {pdfPortals}
    {referencePortals}
    <input ref={file} type="file" hidden aria-label={t('Suggested attachment files')} onChange={event => {
      const files = [...event.target.files ?? []]; event.target.value = ''
      const captured = picker.current; picker.current = undefined
      if (!files.length || !editable || !captured) return
      try {
        if (captured.retry) commit(editor.retryMarkdownCommentAttachment(captured.draft, captured.retry, files[0]))
        else commit(editor.attachMarkdownCommentFiles(files, captured.draft, captured.at, captured.replace))
      } catch (error) { report(error) }
    }} />
    {!!draft.attachments?.length && <div aria-label={t('Attachment imports')}>
      <p role="status">{t('Finish importing suggested attachments before posting.')}</p>
      {draft.attachments.map(item => <div key={item.id}><span>{item.name}</span>
        {(item.error || editor.attachmentPrepared(item.id)) && <p role="status">{t((item.error || 'Imported; waiting for the remaining files.') as MessageKey, {} as never)}</p>}
        <div className={css.commentActions}>
          <button disabled={!editable || editor.attachmentPrepared(item.id) && !item.error && item.at !== null} onClick={() => { try { commit(editor.retryMarkdownCommentAttachment(latest.current.draft, item.id, undefined, item.at === null ? view.current!.state.selection.main.head : undefined)) } catch (error) { report(error) } }}>{t(item.at === null ? 'Insert at caret' : 'Retry')}</button>
          {!item.ref && <button disabled={!editable} onClick={() => choose(item.id)}>{t('Choose file again')}</button>}
          <button disabled={!editable} onClick={() => { try { commit(editor.cancelMarkdownCommentAttachment(latest.current.draft, item.id)) } catch (error) { report(error) } }}>{t('Cancel import')}</button>
          {item.batch && draft.attachments!.find(row => row.batch === item.batch)?.id === item.id && <button disabled={!editable} onClick={() => { try { commit(editor.cancelMarkdownCommentAttachment(latest.current.draft, item.id, true)) } catch (error) { report(error) } }}>{t('Cancel batch')}</button>}
        </div>
      </div>)}
    </div>}
  </div>
}
