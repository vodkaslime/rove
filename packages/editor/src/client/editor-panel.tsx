import { WritingToolbar } from './writing-toolbar.js'
import { WritingInsertMenu } from './writing-insert-menu.js'
import writingCss from './writing-toolbar.module.css'
import { writePassageLink } from './passage-clipboard.js'
import { ExternalLinkRepairDialog, LibraryMoveRecoveryDialog } from './library-moves.js'
import { LivePresencePanel } from './live-presence-panel.js'
import { MarkdownComments } from './markdown-comments.js'
import { MarkdownWebDialog } from './markdown-web.js'
import { MarkdownEmbedForm } from './markdown-embed-form.js'
import { MarkdownImageForm } from './markdown-image-form.js'
import { WebImageDialog } from './web-image.js'
import { linkMessages } from './markdown-link-tools.js'
import { blockMenuMessages } from './markdown-block-menu.js'
import { sourcePhrases } from './source-phrases.js'
import type { SourceReplacement } from '../shared/source-attachments.js'
import { formatMessages } from './markdown-format-toolbar.js'
import { MarkdownLinkDialog } from './markdown-link-dialog.js'
import type { EditorSnapshot, MarkdownLinkCapture, MarkdownWebCapture, MarkdownEmbedCapture, MarkdownImageCapture } from './controller.js'
import { ReusableContentPicker } from './reusable-picker.js'
import type { ReusablePreviewOptions } from './reusable-preview.js'
import { MarkdownReadingPanel } from './markdown-reading-panel.js'
import { tableMessages, focusMarkdownTable } from './markdown-tables.js'
import { codeMessages } from './markdown-code.js'
import { SaveMarkdownReusable, MarkdownReusablePicker } from './markdown-reuse.js'
import { markdownReuse, type MarkdownReusable } from '../shared/markdown-reuse.js'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import { EditorSettingsPanel } from './preferences-panel.js'
import { EditorSyncPanel, SyncIndicator } from './document-sync-panel.js'
import { FileError } from './file-error.js'
import { FileDestination } from './file-destination.js'
import css from './editor.module.css'
import documentCss from './document.module.css'
import code from './code-surface.module.css'
import { SourceConflicts } from './source-conflicts.js'
import { SourceHistoryDialog } from './source-history.js'
import { EditorIcon } from './editor-icons.js'
import { SourceAttachmentPanel } from './source-attachment-panel.js'
import { MarkdownProperties } from './markdown-metadata.js'
import { onEditorTabsWheel, useEditorTabReveal } from './editor-tabs.js'
import { MarkdownMoveDialog, MarkdownMoveRecoveryDialog } from './markdown-moves.js'
import { editorFileDrop } from './file-drop.js'
import { markdownFile } from '../shared/markdown-library.js'
import { useEditorMenu } from './editor-menu.js'
import { markdownClipboard } from './markdown-clipboard.js'
import { registerMarkdownDrag } from './document-drag.js'
import { BlockTransferDialog } from './document-block-transfer.js'
import { markdownTransferTarget, type MarkdownTransferTarget } from './content-transfer-target.js'

function FileBrowser({ editor, t, onOpen }: { editor: EditorController; t: Translate; onOpen(path: string): void }) {
  const [directory, setDirectory] = useState('.'), [filter, setFilter] = useState(''), [version, refresh] = useState(0), [path, setPath] = useState('')
  const [listing, setListing] = useState<Awaited<ReturnType<EditorController['browse']>>>(), [error, setError] = useState('')
  useEffect(() => {
    let live = true; setListing(undefined); setError('')
    void editor.browse(directory).then(result => { if (live) setListing(result) }).catch(error => { if (live) setError(String(error.message || error)) })
    return () => { live = false }
  }, [editor, directory, version])
  return <div className={css.browser}>
    <form className={css.filePath} onSubmit={event => { event.preventDefault(); if (path.trim()) onOpen(path.trim()) }}>
      <input autoFocus aria-label={t('File path')} placeholder={t('Workspace file path')} value={path} onChange={event => setPath(event.target.value)} />
      <button disabled={!path.trim()}>{t('Open')}</button>
    </form>
    <div className={css.actions}><button disabled={directory === '.'} onClick={() => { setDirectory(directory.split('/').slice(0, -1).join('/') || '.'); setFilter('') }}>{t('Parent folder')}</button><button onClick={() => refresh(value => value + 1)}>{t('Refresh')}</button></div>
    <p className={css.help}>{directory}</p>
    <input type="search" aria-label={t('Filter files')} placeholder={t('Filter files')} value={filter} onChange={event => setFilter(event.target.value)} />
    {!listing && !error && <p role="status">{t('Loading…')}</p>}
    {listing && <ul>{listing.entries.filter(entry => entry.name.toLowerCase().includes(filter.toLowerCase())).map(entry => <li key={entry.name}>
      <button title={entry.name} onClick={() => { const path = directory === '.' ? entry.name : directory + '/' + entry.name; if (entry.type === 'directory') { setDirectory(path); setFilter('') } else onOpen(path) }}><span aria-hidden="true">{entry.type === 'directory' ? '▸' : '·'}</span>{entry.name}</button>
    </li>)}</ul>}
    {listing && !listing.entries.length && <p>{t('This folder is empty.')}</p>}
    {listing?.truncated && <p role="status">{t('Showing the first 500 entries. Enter a file path to open another file.')}</p>}
    {error && <p role="alert">{error}</p>}
  </div>
}

export function EditorPanel({ editor, t, back, embedded, slot, active = true, toolbarHost, extraActions, extraStatus, closeRequest, closedRequest, reusablePreview, reusableContext, recoverMoves }: { editor: EditorController; t: Translate; back?: () => void; embedded?: boolean; slot?: number; active?: boolean; toolbarHost?: HTMLElement | null; extraActions?: ReactNode; extraStatus?: ReactNode; closeRequest?: string; closedRequest?(): void; reusablePreview?(record: MarkdownReusable): ReactNode; reusableContext?: Omit<ReusablePreviewOptions, 't'>; recoverMoves?(): void }) {
  const state = useSyncExternalStore(editor.subscribe, () => slot === undefined ? editor.getSnapshot() : editor.getPaneSnapshot(slot))
  const workspace = !editor.info.documentOnly
  const [repairLinks, setRepairLinks] = useState(false)
  const area = useRef<HTMLDivElement>(null), tabs = useRef<HTMLDivElement>(null), menu = useRef<HTMLDetailsElement>(null), closeDialog = useRef<HTMLDialogElement>(null)
  const floatingMenu = useEditorMenu(menu)
  const [panel, setPanel] = useState<'files' | 'settings' | 'sync' | 'live' | 'properties' | 'imports' | 'outline' | 'statistics' | 'comments'>(), [closing, setClosing] = useState<string>(), [error, setError] = useState(''), [destination, setDestination] = useState(false)
  const [focusComment, setFocusComment] = useState(false)
  const [conflicts, setConflicts] = useState(false)
  const [link, setLink] = useState<MarkdownLinkCapture>()
  const [web, setWeb] = useState<MarkdownWebCapture>()
  const [embed, setEmbed] = useState<MarkdownEmbedCapture>()
  const [image, setImage] = useState<MarkdownImageCapture>()
  const [webImage, setWebImage] = useState<EditorSnapshot>()
  const [history, setHistory] = useState(false)
  const [pasting, setPasting] = useState(false)
  const [transfer, setTransfer] = useState<{ source: MarkdownTransferTarget; kind: 'copy' | 'move' }>()
  const [moving, setMoving] = useState(false), [moveRecovery, setMoveRecovery] = useState(false)
  const [reuse, setReuse] = useState<'save-template' | 'save-fragment' | 'template' | 'fragment'>()
  const attachmentInput = useRef<HTMLInputElement>(null), attachmentTarget = useRef<ReturnType<EditorController['getSnapshot']>>(undefined)
  const attachmentReplacement = useRef<SourceReplacement>(undefined), reuseTarget = useRef<ReturnType<EditorController['getSnapshot']>>(undefined)
  useEffect(() => {
    const input = attachmentInput.current!
    const cancel = () => { attachmentReplacement.current = undefined; attachmentTarget.current = undefined }
    input.addEventListener('cancel', cancel); return () => input.removeEventListener('cancel', cancel)
  }, [])
  const writing = editor.writingState(slot)
  const write = (operation: () => void) => {
    if (slot !== undefined && !editor.activateSourcePane(slot)) return
    if (editor.getSnapshot().reading || editor.getSnapshot().busy) return
    operation()
  }
  const imports = editor.attachmentImports(state.documentId)
  const closingComments = closing && (editor.markdownCommentDraft(closing, 0) || editor.markdownCommentDraft(closing, 1))
  useEffect(() => {
    editor.label(t('Editor text'))
    editor.localize({ 'Document comments': t('Document comments'), 'Document properties': t('Document properties'), 'Web link': t('Web link'), 'Open in browser': t('Open in browser'), 'Link definitions': t('Link definitions'), 'Edit link definitions': t('Edit link definitions'), ...Object.fromEntries([...tableMessages, ...codeMessages, ...formatMessages, ...linkMessages, ...blockMenuMessages].map(key => [key, t(key, {} as never)])), ...sourcePhrases(t), 'Toggle Markdown checkbox': t('Toggle Markdown checkbox'), 'Image details': t('Image details'), 'Resize image': t('Resize image'), 'Edit image source': t('Edit image source'), 'Image unavailable': t('Image unavailable'), 'Linked document': t('Linked document'), 'Open document': t('Open document'), 'Untitled': t('Untitled'), 'This document is empty.': t('This document is empty.'), 'The linked document is unavailable or its identity is ambiguous. Check the library and Trash.': t('The linked document is unavailable or its identity is ambiguous. Check the library and Trash.'), 'Invalid document link.': t('Invalid document link.'), 'Linked file': t('Linked file'), 'Open': t('Open'), 'Retry image': t('Retry image'), 'Remote image': t('Remote image'), 'View original image': t('View original image'), 'Edit embed source': t('Edit embed source'), 'Retry attachment': t('Retry attachment'), 'Preview attachment': t('Preview attachment'), 'Attachment unavailable.': t('Attachment unavailable.'), 'Loading attachment…': t('Loading attachment…'), 'Inline formula': t('Inline formula'), 'Math formula': t('Math formula'), 'Mermaid diagram': t('Mermaid diagram'), 'Edit inline formula': t('Edit inline formula'), 'Edit formula': t('Edit formula'), 'Edit diagram': t('Edit diagram'), 'Rendering preview…': t('Rendering preview…'), 'Preview unavailable. Your source is retained.': t('Preview unavailable. Your source is retained.'), 'Show error details': t('Show error details'), 'Technical content exceeds the preview limit.': t('Technical content exceeds the preview limit.'), 'Diagram configuration, HTML and external resources are not supported.': t('Diagram configuration, HTML and external resources are not supported.') })
  }, [editor, t('Editor text')])
  // Initialize labels before mounting; later phrase changes update this view.
  useEffect(() => editor.attach(area.current!, t('Editor text'), slot, () => setPanel('properties'), () => { setFocusComment(false); setPanel('comments') }), [editor, slot])
  useEffect(() => editor.onMarkdownLink(slot ?? 0, setLink), [editor, slot])
  useEffect(() => editor.onMarkdownWeb(slot ?? 0, setWeb), [editor, slot])
  useEffect(() => editor.onMarkdownEmbed(slot ?? 0, setEmbed), [editor, slot])
  useEffect(() => editor.onMarkdownImage(slot ?? 0, setImage), [editor, slot])
  useEffect(() => editor.onMarkdownBlocks(slot ?? 0, {
    attachments: replace => { attachmentTarget.current = editor.getSnapshot(); attachmentReplacement.current = replace; attachmentInput.current?.click() },
    link: () => { editor.requestMarkdownLink(undefined, true) },
    ...(reusableContext ? { web: (replace: SourceReplacement) => { editor.requestMarkdownWeb(undefined, undefined, replace) } } : {}),
    ...(reusableContext ? { embed: (replace: SourceReplacement) => { editor.requestMarkdownEmbed(undefined, undefined, replace) } } : {}),
    ...(workspace ? { fragment: () => { reuseTarget.current = editor.getSnapshot(); setReuse('fragment') } } : {}),
  }), [editor, slot, !!reusableContext])
  useEffect(() => reusableContext && area.current ? registerMarkdownDrag(reusableContext.notes, editor, area.current, slot) : undefined, [editor, reusableContext?.notes, slot])
  useEffect(() => {
    if (!reusableContext) return
    return markdownClipboard(area.current!, editor, reusableContext.notes, (busy, message) => {
      setPasting(busy); if (message !== undefined) setError(message)
    })
  }, [editor, reusableContext?.notes])
  useEffect(() => { setError(''); if (state.language !== 'markdown' && ['properties', 'outline', 'statistics', 'comments'].includes(panel ?? '')) setPanel(undefined) }, [state.path, state.documentId, state.language])
  useEditorTabReveal(tabs, state.documentId + ':' + state.documents.map(doc => doc.id + doc.path).join('|'))
  useEffect(() => { if (closing) closeDialog.current?.showModal() }, [closing])
  const run = async (operation: () => unknown) => { setError(''); if (menu.current) menu.current.open = false; try { await operation() } catch (error) { setError(error instanceof Error ? error.message : String(error)) } }
  const addComment = () => {
    if (slot !== undefined && !editor.activateSourcePane(slot)) return
    setFocusComment(true); setPanel('comments')
    void run(() => editor.beginMarkdownComment(state.documentId, slot ?? 0, { body: [{ id: crypto.randomUUID(), type: 'paragraph', content: [] }] }))
  }
  const pendingFocus = useRef<{ expected?: Pick<EditorSnapshot, 'documentId' | 'revision' | 'from' | 'to'> }>(undefined)
  const [focusRequest, setFocusRequest] = useState(0)
  const focusEditor = (expected?: Pick<EditorSnapshot, 'documentId' | 'revision' | 'from' | 'to'>) => {
    pendingFocus.current = { expected }; setFocusRequest(value => value + 1)
  }
  // Focus after React removes the modal. A scheduled frame can run before a
  // concurrent commit, when the browser still considers the source pane inert.
  useLayoutEffect(() => {
    const request = pendingFocus.current; pendingFocus.current = undefined
    if (request) editor.focusSourcePane(slot, request.expected)
  }, [editor, slot, focusRequest])
  const saveAs = () => { if (menu.current) menu.current.open = false; setDestination(true) }
  const save = () => { if (!state.path) { saveAs(); return }; void run(() => editor.save()) }
  const open = (path: string) => { void run(async () => { await editor.open(path); if (editor.getSnapshot().path === path && !editor.getSnapshot().error) { setPanel(undefined); focusEditor() } }) }
  const newFile = () => { void run(() => editor.newDocument()); focusEditor() }
  const newMarkdown = () => { void run(async () => { await editor.newMarkdown(t('Untitled')); setPanel(undefined); focusEditor() }) }
  useEffect(() => {
    if (!closeRequest) return
    void run(async () => { if (editor.getSnapshot().autoSave) await editor.flushDocument(closeRequest); if (!editor.closeDocument(closeRequest)) setClosing(closeRequest); closedRequest?.() })
  }, [closeRequest])
  const actions = <details ref={menu} onToggle={floatingMenu.onToggle} onKeyDownCapture={floatingMenu.onKeyDownCapture} className={css.menu} onKeyDown={event => { if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus() } }}>
        <summary aria-label={t('Editor actions')} title={t('Editor actions')}><EditorIcon name="more" /></summary>
        <div {...floatingMenu.panel} className={css.menuItems} onClick={event => { if (event.target instanceof Element && event.target.closest('button') && menu.current) menu.current.open = false }}>
          <button className={css.compactMenuAction} onClick={() => setPanel('files')}>{t('Browse files')}</button>
          <button className={css.compactMenuAction} onClick={editor.find}>{t(state.reading ? 'Find in document' : 'Find and replace')}</button>
          <button className={css.compactMenuAction} onClick={() => setPanel('settings')}>{t('Editor settings')}</button>
          {state.language === 'markdown' && <>
            <button aria-pressed={state.reading} onClick={() => { editor.setReading(!state.reading); setPanel(undefined); focusEditor() }}>{t(state.reading ? 'Edit document' : 'Reading mode')}</button>
            <button onClick={() => { setFocusComment(false); setPanel('comments') }}>{t('Document comments')}</button>
            <button disabled={state.reading || state.busy || state.from === state.to} onClick={addComment}>{t('Add comment')}</button>
            <button disabled={!state.path || state.busy} onClick={() => void run(async () => { if (slot !== undefined && !editor.activateSourcePane(slot)) return; await editor.copyMarkdownPassageLink(writePassageLink) })}>{t('Copy link to passage')}</button>
            <button onClick={() => setPanel('outline')}>{t('Document outline')}</button>
            <button onClick={() => setPanel('statistics')}>{t('Document statistics')}</button>
            {state.path && <button onClick={() => setPanel('live')}>{t('Live editing')}</button>}
          </>}
          {extraActions}
          {state.language === 'markdown' && reusableContext && <button disabled={state.reading || state.busy} onClick={() => { if (slot !== undefined) editor.activateSourcePane(slot); editor.requestMarkdownEmbed() }}>{t('Embed document')}</button>}
          {state.language === 'markdown' && <button disabled={state.reading || state.busy} onClick={() => { if (slot !== undefined) editor.activateSourcePane(slot); editor.requestMarkdownImage() }}>{t('Image details')}</button>}
          {state.language === 'markdown' && editor.documents && <button disabled={state.reading || state.busy || !state.path} onClick={() => { if (slot !== undefined && !editor.activateSourcePane(slot)) return; setWebImage(editor.getSnapshot()) }}>{t('Insert image from URL')}</button>}
          {!embedded && <button disabled={state.busy} onClick={newMarkdown}>{t('New Markdown note')}</button>}
          <button disabled={state.busy} onClick={newFile}>{t('New code file')}</button>
          <button disabled={state.busy} onClick={() => { menu.current!.open = false; save() }}>{t('Save')}</button>
          <button disabled={state.busy} onClick={saveAs}>{t('Save as…')}</button>
          {state.language === 'markdown' && state.path && <button disabled={state.busy} onClick={() => setMoving(true)}>{t('Move or rename Markdown')}</button>}
          {state.language === 'markdown' && state.path && reusableContext && <>
            <button disabled={state.reading || state.busy || state.from === state.to} onClick={() => void run(async () => setTransfer({ source: await markdownTransferTarget(editor, state), kind: 'copy' }))}>{t('Copy to document…')}</button>
            <button disabled={state.reading || state.busy || state.from === state.to} onClick={() => void run(async () => setTransfer({ source: await markdownTransferTarget(editor, state), kind: 'move' }))}>{t('Move to document…')}</button>
          </>}
          {state.language === 'markdown' && state.path && reusableContext && <button disabled={state.busy || state.reading} onClick={() => setRepairLinks(true)}>{t('Repair moved-file links')}</button>}
          {state.language === 'markdown' && state.path && <button disabled={state.busy} onClick={() => setHistory(true)}>{t('Version history')}</button>}
          {!recoverMoves && <button disabled={state.busy} onClick={() => setMoveRecovery(true)}>{t('File move recovery')}</button>}
          <button disabled={state.busy || state.dirty || !state.path} onClick={() => void run(() => editor.open(state.path, false, true))}>{t('Reload from disk')}</button>
          {state.dirty && <details className={css.discard}><summary>{t('Discard changes…')}</summary>
            <p>{t('Reload this file to discard your draft and load the current disk version.')}</p>
            <button disabled={state.busy || state.saving || !state.path} onClick={() => void run(() => editor.open(state.path, false, true))}>{t('Discard draft and open')}</button>
            <button disabled={state.busy || state.saving} onClick={() => void run(() => editor.discardDraft())}>{t('Discard draft')}</button>
          </details>}
          <hr />
          <button disabled={state.reading || !state.canUndo || state.busy} onClick={() => void run(editor.undo)}>{t('Undo')}</button>
          <button disabled={state.reading || !state.canRedo || state.busy} onClick={() => void run(editor.redo)}>{t('Redo')}</button>
          <button onClick={() => void run(editor.goToLine)}>{t('Go to line')}</button>
          <button disabled={state.reading} onClick={() => void run(() => editor.command('indent'))}>{t('Indent')}</button>
          <button disabled={state.reading} onClick={() => void run(() => editor.command('outdent'))}>{t('Outdent')}</button>
          <button disabled={state.reading} onClick={() => void run(() => editor.command('comment'))}>{t('Toggle comment')}</button>
          <hr /><button onClick={() => { if (menu.current) menu.current.open = false; setReuse('template') }}>{t('New from template')}</button>
          {state.language === 'markdown' && <><hr />{reusableContext && <button disabled={state.reading || state.busy} onClick={() => { if (menu.current) menu.current.open = false; if (slot !== undefined) editor.activateSourcePane(slot); editor.requestMarkdownWeb() }}>{t('Insert or edit web card')}</button>}<button onClick={() => { if (menu.current) menu.current.open = false; setReuse('save-template') }}>{t('Save as template')}</button><button onClick={() => { if (menu.current) menu.current.open = false; setReuse('save-fragment') }}>{t('Save as fragment')}</button><button disabled={state.reading} onClick={() => { if (menu.current) menu.current.open = false; setReuse('fragment') }}>{t('Insert fragment')}</button>{markdownReuse(state.text) && <button disabled={state.reading} onClick={() => void run(() => editor.removeReuseMarker())}>{t('Remove from reusable content')}</button>}<hr /><button disabled={state.reading} onClick={() => void run(() => editor.insertMarkdownTable())}>{t('Insert table')}</button><button disabled={state.reading} onClick={() => { attachmentTarget.current = editor.getSnapshot(); attachmentReplacement.current = undefined; attachmentInput.current?.click() }}>{t('Insert attachments')}</button><button disabled={!imports.length} onClick={() => setPanel('imports')}>{t('Attachment imports')}</button><button onClick={() => setPanel(panel === 'properties' ? undefined : 'properties')}>{t('Document properties')}</button><button disabled={state.reading} onClick={() => { if (slot !== undefined) editor.activateSourcePane(slot); editor.requestMarkdownLink() }}>{t('Insert or edit link')}</button><button onClick={() => void run(() => editor.followMarkdownLink())}>{t('Follow document link')}</button><button disabled={state.reading} onClick={() => void run(() => editor.formatMarkdown('bold'))}>{t('Bold selection')}</button><button disabled={state.reading} onClick={() => void run(() => editor.formatMarkdown('italic'))}>{t('Italic selection')}</button><button disabled={state.reading} onClick={() => void run(() => editor.formatMarkdown('strike'))}>{t('Strikethrough selection')}</button><button disabled={state.reading} onClick={() => void run(() => editor.formatMarkdown('code'))}>{t('Inline code selection')}</button><button disabled={state.reading} onClick={() => void run(() => editor.formatMarkdown('heading'))}>{t('Toggle Markdown heading')}</button></>}
          <div className={css.menuInfo}><span>{t('Ln {line}, Col {column}', { line: state.line, column: state.column })}</span><span>{state.language} · {t('UTF-8')} · {state.eol === '\r\n' ? t('CRLF') : t('LF')}</span><span>{t('{count} bytes', { count: state.bytes })}</span></div>
        </div>
      </details>
  return <section className={css.editor} {...editorFileDrop} aria-label={embedded ? undefined : t('Text editor')} onKeyDownCapture={event => {
    // Nested private suggestions own their source, widgets and typing history.
    if (event.nativeEvent.isComposing || (event.target as Element).closest('dialog, [data-markdown-suggestion-editor]')) return
    if ((event.metaKey || event.ctrlKey) && event.altKey && event.key.toLowerCase() === 'm' && state.language === 'markdown' && (event.target as Element).closest('.cm-content')) { event.preventDefault(); event.stopPropagation(); if (!state.reading) addComment(); return }
    if ((event.metaKey || event.ctrlKey) && !event.altKey && ['z', 'y'].includes(event.key.toLowerCase()) && (event.target as Element).closest('.cm-content') && !(event.target as Element).closest('[data-markdown-table] textarea')) {
      event.preventDefault(); event.stopPropagation()
      if (event.key.toLowerCase() === 'y' || event.shiftKey) editor.redo(); else editor.undo()
      return
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's' && !event.altKey) {
      event.preventDefault(); event.stopPropagation()
      if (event.shiftKey && workspace) saveAs(); else save()
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'o' && !event.altKey) { event.preventDefault(); event.stopPropagation(); if (workspace) setPanel('files') }
  }}>
    {!embedded && <header className={css.toolbar} data-editor-toolbar>
      {back && <button className={css.icon} aria-label={t('Back to documents')} title={t('Back to documents')} onClick={back}><EditorIcon name="back" /></button>}
      <button className={css.icon} data-editor-secondary aria-label={t('Browse files')} title={t('Browse files')} aria-expanded={panel === 'files'} onClick={() => setPanel(panel === 'files' ? undefined : 'files')}><EditorIcon name="files" /></button>
      <div ref={tabs} className={css.documents} role="tablist" aria-label={t('Open documents')} onWheel={onEditorTabsWheel}>
      {state.documents.map((doc, index) => <div key={doc.id} className={css.document} data-selected={doc.id === state.documentId}>
        <button role="tab" tabIndex={doc.id === state.documentId ? 0 : -1} aria-selected={doc.id === state.documentId} title={doc.path || t('Untitled')} disabled={state.busy} onClick={() => editor.switchDocument(doc.id)} onKeyDown={event => {
          if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
          const next = state.documents[(index + (event.key === 'ArrowRight' ? 1 : -1) + state.documents.length) % state.documents.length]!
          editor.switchDocument(next.id); const buttons = event.currentTarget.closest('[role=tablist]')?.querySelectorAll<HTMLButtonElement>('[role=tab]'); buttons?.[(index + (event.key === 'ArrowRight' ? 1 : -1) + state.documents.length) % state.documents.length]?.focus(); event.preventDefault()
        }}>{doc.dirty && (!state.autoSave || !doc.path) && <span aria-label={t('Unsaved changes')}>●</span>}{doc.path.split(/[\\/]/).at(-1) || t('Untitled')}</button>
        <button className={css.icon} disabled={state.busy} aria-label={t('Close document {name}', { name: doc.path || t('Untitled') })} onClick={() => void run(async () => { if (state.autoSave) await editor.flushDocument(doc.id); if (!editor.closeDocument(doc.id)) setClosing(doc.id) })}>×</button>
      </div>)}
      </div>
      <button className={css.icon} aria-label={t(markdownFile(state.path) ? 'New Markdown note' : 'New code file')} title={t(markdownFile(state.path) ? 'New Markdown note' : 'New code file')} disabled={state.busy} onClick={markdownFile(state.path) ? newMarkdown : newFile}><EditorIcon name="plus" /></button>
      <button className={css.icon} data-editor-secondary aria-label={t(state.reading ? 'Find in document' : 'Find and replace')} title={t(state.reading ? 'Find in document' : 'Find and replace')} onClick={editor.find}><EditorIcon name="search" /></button>
      <button className={css.icon} data-editor-secondary aria-label={t('Editor settings')} title={t('Editor settings')} aria-expanded={panel === 'settings'} onClick={() => setPanel(panel === 'settings' ? undefined : 'settings')}><EditorIcon name="settings" /></button>
      {actions}
    </header>}
    {embedded && toolbarHost && createPortal(<>
      <button className={css.icon} data-editor-secondary aria-label={t('Browse files')} title={t('Browse files')} aria-expanded={panel === 'files'} onClick={() => setPanel(panel === 'files' ? undefined : 'files')}><EditorIcon name="files" /></button>
      <button className={css.icon} data-editor-secondary aria-label={t(state.reading ? 'Find in document' : 'Find and replace')} title={t(state.reading ? 'Find in document' : 'Find and replace')} onClick={editor.find}><EditorIcon name="search" /></button>
      <button className={css.icon} data-editor-secondary aria-label={t('Editor settings')} title={t('Editor settings')} aria-expanded={panel === 'settings'} onClick={() => setPanel(panel === 'settings' ? undefined : 'settings')}><EditorIcon name="settings" /></button>
      {actions}
    </>, toolbarHost)}
    <input ref={attachmentInput} hidden type="file" multiple aria-label={t('Attachment files')} onChange={event => { const files = [...event.target.files ?? []], target = attachmentTarget.current ?? editor.getSnapshot(), replace = attachmentReplacement.current; event.target.value = ''; attachmentReplacement.current = undefined; attachmentTarget.current = undefined; if (files.length) void run(() => editor.attachFiles(files, target, target.to, replace)) }} />
    <div className={`${css.body} ${documentCss.discussionLayout}`} data-document-discussion-layout>
      {active && (panel === 'outline' || panel === 'statistics') && state.language === 'markdown' && <MarkdownReadingPanel editor={editor} text={state.text} path={state.path} mode={panel} language={reusableContext?.language ?? document.documentElement.lang ?? 'en'} t={t} close={() => setPanel(undefined)} reveal={anchor => { void run(() => { editor.revealMarkdown(anchor, undefined, 'start'); setPanel(undefined) }) }} />}
      <div className={writingCss.source}>
      {state.language === 'markdown' && !state.reading && <WritingToolbar t={t} {...writing} disabled={state.busy || state.conflict}
        setStyle={style => write(() => editor.styleMarkdown(style))} format={kind => write(() => { editor.formatMarkdown(kind) })}
        focus={() => editor.focusSourcePane(slot)} link={() => write(() => { editor.requestMarkdownLink() })}
        insert={<WritingInsertMenu t={t} disabled={state.busy || state.conflict || writing.insertDisabled} items={[
          { id: 'attachments', label: t('Insert attachments'), run: () => write(() => { attachmentTarget.current = editor.getSnapshot(); attachmentReplacement.current = undefined; attachmentInput.current?.click() }) },
          ...([{ id: 'table', label: 'Insert table' }, { id: 'code', label: 'Code block' }, { id: 'divider', label: 'Divider' }, { id: 'math', label: 'Math formula' }, { id: 'mermaid', label: 'Mermaid diagram' }] as const)
            .map(item => ({ id: item.id, label: t(item.label), run: () => write(() => editor.insertMarkdownBlock(item.id)) })),
          ...(reusableContext ? [{ id: 'web', label: t('Link card'), run: () => write(() => { editor.requestMarkdownWeb() }) }, { id: 'embed', label: t('Embed document'), run: () => write(() => { editor.requestMarkdownEmbed() }) }] : []),
          ...(workspace ? [{ id: 'fragment', label: t('Insert fragment'), run: () => write(() => { reuseTarget.current = editor.getSnapshot(); setReuse('fragment') }) }] : []),
        ]} />} />}
      <div className={`${css.surface} ${code.surface}`} data-document-writing-surface ref={area} />
      </div>
      {active && panel === 'comments' && state.language === 'markdown' && <MarkdownComments key={state.documentId + ':' + (slot ?? 0)} editor={editor} state={state} slot={slot ?? 0} language={reusableContext?.language ?? 'en'} theme={reusableContext?.theme ?? 'dark'} t={t} close={() => { setPanel(undefined); focusEditor() }} focus={focusComment} />}
      {active && panel === 'settings' && <EditorSettingsPanel editor={editor} t={t} document={state.language === 'markdown' && (state.reading || state.markdownMode === 'live')} files opener={menu.current?.querySelector('summary')} close={() => setPanel(undefined)} />}
      {active && panel === 'sync' && <EditorSyncPanel editor={editor} t={t} close={() => setPanel(undefined)} />}
      {active && panel === 'live' && <aside className={css.drawer} aria-label={t('Live editing')}>
        <header><strong>{t('Live editing')}</strong><button className={css.icon} aria-label={t('Close editor panel')} onClick={() => setPanel(undefined)}>×</button></header>
        <p className={css.help}>{t('Edit this Markdown file together from clients connected to the same workspace Host. Changes save locally as you type.')}</p>
        <p className={css.help}>{t('Requires existing workspace access. This does not create a public link or invite a guest.')}</p>
        <LivePresencePanel t={t} session={state.liveEditing} />
        {state.liveEditing ? <>
          <p role="status">{t(state.liveEditing.error ? 'Live editing needs attention' : state.liveEditing.role === 'read' ? 'Following live changes' : 'Live editing connected')}</p>
          {state.liveEditing.error && <><FileError detail={state.liveEditing.error} t={t} /><p className={css.help}>{t('Your draft is kept on this device. Retry the connection, or leave to compare with the saved file.')}</p></>}
          <div className={css.actions}>
            {state.liveEditing.error && <button disabled={state.busy} onClick={() => void run(() => editor.retryLiveText(state.documentId))}>{t('Retry connection')}</button>}
            <button disabled={state.busy} onClick={() => void run(() => editor.leaveLiveText(state.documentId))}>{t('Leave live editing')}</button>
          </div>
        </> : <div className={css.actions}>
          <button disabled={state.busy || state.conflict} onClick={() => void run(() => editor.joinLiveText('write'))}>{t('Join live editing')}</button>
          <button disabled={state.busy || state.conflict} onClick={() => void run(() => editor.joinLiveText('read'))}>{t('Follow live changes')}</button>
        </div>}
      </aside>}
      {active && (panel === 'files' || panel === 'properties' || panel === 'imports') && <aside className={css.drawer} aria-label={panel === 'files' ? t('Browse files') : panel === 'properties' ? t('Document properties') : t('Attachment imports')}>
        <header><strong>{panel === 'files' ? t('Files') : panel === 'properties' ? t('Document properties') : t('Attachment imports')}</strong><button className={css.icon} aria-label={t('Close editor panel')} onClick={() => setPanel(undefined)}>×</button></header>
        {panel === 'files' ? <FileBrowser editor={editor} t={t} onOpen={open} /> : panel === 'properties' ? <MarkdownProperties key={state.documentId} editor={editor} state={state} t={t} source={() => { setPanel(undefined); editor.showMetadataSource() }} /> : <SourceAttachmentPanel editor={editor} t={t} />}
      </aside>}
    </div>
    <div className={css.status} role="status">
      {state.liveEditing && (workspace ? <button onClick={() => setPanel('live')}>{t(state.liveEditing.error ? 'Live editing needs attention' : 'Live editing')}</button> : <span>{t(state.liveEditing.error ? 'Live editing needs attention' : 'Live editing')}</span>)}
      {imports.length > 0 && <button onClick={() => setPanel('imports')}>{t(imports.some(item => item.busy) ? 'Uploading…' : 'Attachment import needs attention')}</button>}
      <span>{state.busy ? t('Working…') : pasting ? t('Pasting rich content…') : state.saving ? t('Saving…') : editor.info.privateDraft ? t(state.durable ? 'Private draft saved on this device.' : 'Changes pending') : state.dirty ? t(state.autoSave && state.path ? 'Changes pending' : 'Unsaved changes') : state.notice ? t(state.notice as MessageKey, {} as never) : t(state.path ? workspace ? 'Saved locally' : "Saved to the owner's device" : 'Ready')}</span>
      {!editor.info.privateDraft && state.dirty && state.durable && (!state.autoSave || !state.path || state.error) && <span>{t('Draft kept on this device.')}</span>}
      {state.language === 'markdown' && <select className={css.markdownMode} aria-label={t('Markdown view')} value={state.reading ? 'reading' : state.markdownMode} onChange={event => { if (slot !== undefined && !editor.activateSourcePane(slot)) return; const mode = event.target.value; editor.setReading(mode === 'reading'); if (mode !== 'reading') editor.setMarkdownMode(mode as 'live' | 'source'); setPanel(undefined) }}><option value="reading">{t('Reading mode')}</option><option value="live">{t('Live Markdown')}</option><option value="source">{t('Markdown source')}</option></select>}
      {extraStatus}
      <SyncIndicator editor={editor} t={t} open={() => setPanel('sync')} />
      {!state.reading && (state.language !== 'markdown' || state.markdownMode === 'source') && <><button className={css.sourceDetail} onClick={editor.goToLine}>{t('Ln {line}, Col {column}', { line: state.line, column: state.column })}</button>
      <span className={css.sourceDetail}>{state.language} · {t('UTF-8')} · {state.eol === '\r\n' ? t('CRLF') : t('LF')}</span><span className={css.sourceDetail}>{t('{count} bytes', { count: state.bytes })}</span></>}
    </div>
    {workspace && state.anyDirty && !state.durable && <p className={css.message} role="alert">{t('Pending changes, including private comment drafts, are not saved for recovery. Keep this window open.')}</p>}
    {workspace && !state.durable && <p className={css.message} role="alert">{t('Draft recovery is unavailable. Save your file before closing or disabling this module.')}</p>}
    {state.historyWarning && <div className={css.message} role="status">{t(state.historyWarning as MessageKey, {} as never)} <button onClick={() => setHistory(true)}>{t('Version history')}</button></div>}
    {(state.error || error) && <div className={css.message} role="alert"><strong>{t('The file operation did not finish. Your current text is retained.')}</strong><FileError detail={error || state.error} t={t} />
      {state.error && (state.external ? <button onClick={() => setConflicts(true)}>{t('Compare file versions')}</button> : state.path && !state.conflict ? <button disabled={state.saving} onClick={() => void editor.save()}>{t('Retry file save')}</button> : null)}
    </div>}
    {repairLinks && reusableContext && <ExternalLinkRepairDialog editor={editor} notes={reusableContext.notes} t={t} close={() => setRepairLinks(false)} recover={() => { if (recoverMoves) recoverMoves(); else setMoveRecovery(true) }} />}
    {closing && <dialog ref={closeDialog} className={css.dialog} aria-label={t('Close unsaved document?')} onCancel={() => setClosing(undefined)}>
      <h3>{t('Close unsaved document?')}</h3><p>{t('Closing this document discards its unsaved changes. Other documents are kept.')}</p>
      {closingComments && <p>{t('Closing this file also discards its unposted comment drafts. Posted discussions stay in the file.')}</p>}
      <div className={css.actions}><button autoFocus onClick={() => setClosing(undefined)}>{t('Keep editing')}</button><button onClick={() => { editor.switchDocument(closing); setClosing(undefined); if (closingComments) { setFocusComment(true); setPanel('comments') } else setDestination(true) }}>{t(closingComments ? 'Return to comments' : 'Return to save')}</button><button onClick={() => { editor.closeDocument(closing, true); setClosing(undefined) }}>{t('Discard and close')}</button></div>
    </dialog>}
    {destination && <FileDestination editor={editor} t={t} close={() => { setDestination(false); focusEditor() }} />}
    {link && <MarkdownLinkDialog editor={editor} capture={link} t={t} close={() => { setLink(undefined); requestAnimationFrame(() => { if (!link.view || !focusMarkdownTable(link.view)) focusEditor() }) }} />}
    {conflicts && <SourceConflicts editor={editor} t={t} close={() => setConflicts(false)} />}
    {history && <SourceHistoryDialog editor={editor} t={t} close={() => { setHistory(false); focusEditor() }} />}
    {moving && <MarkdownMoveDialog editor={editor} t={t} close={() => setMoving(false)} recover={() => { if (recoverMoves) recoverMoves(); else setMoveRecovery(true) }} />}
    {moveRecovery && (reusableContext ? <LibraryMoveRecoveryDialog notes={reusableContext.notes} editor={editor} t={t} close={() => setMoveRecovery(false)} /> : <MarkdownMoveRecoveryDialog editor={editor} t={t} close={() => setMoveRecovery(false)} />)}
    {transfer && reusableContext && <BlockTransferDialog {...transfer} {...reusableContext} editor={editor} t={t} close={() => { setTransfer(undefined); focusEditor() }} />}
    {reuse?.startsWith('save-') && <SaveMarkdownReusable editor={editor} kind={reuse === 'save-template' ? 'template' : 'fragment'} t={t} close={() => { setReuse(undefined); focusEditor() }} />}
    {active && web && reusableContext && <MarkdownWebDialog editor={editor} notes={reusableContext.notes} capture={web} t={t} close={() => { setWeb(undefined); focusEditor({ ...web.selection, from: web.cursor.main.anchor, to: web.cursor.main.head }) }} />}
    {active && embed && reusableContext && <MarkdownEmbedForm editor={editor} path={embed.selection.path} target={embed.target} t={t}
      apply={value => editor.applyMarkdownEmbed(embed, value)} close={() => { setEmbed(undefined); focusEditor({ ...embed.selection, from: embed.cursor.main.anchor, to: embed.cursor.main.head }) }} />}
    {active && image && <MarkdownImageForm editor={editor} target={image.target} t={t} apply={(value, file) => editor.applyMarkdownImage(image, value, file)}
      close={() => { setImage(undefined); focusEditor({ ...image.selection, from: image.cursor.main.anchor, to: image.cursor.main.head }) }} />}
    {active && webImage && editor.documents && <WebImageDialog notes={editor.documents} t={t}
      apply={file => { if (slot !== undefined && !editor.activateSourcePane(slot)) throw new Error('The document changed. Preview the edit again.'); editor.attachFiles([file], webImage) }}
      close={() => { setWebImage(undefined); focusEditor(webImage) }} />}
    {(reuse === 'template' || reuse === 'fragment') && (reusableContext ? <ReusableContentPicker {...reusableContext} editor={editor} kind={reuse} t={t} destination={{ format: 'markdown' }} sourceTarget={reuseTarget.current} close={() => { const expected = reuseTarget.current; reuseTarget.current = undefined; setReuse(undefined); focusEditor(expected) }} /> : <MarkdownReusablePicker editor={editor} kind={reuse} t={t} preview={reusablePreview} sourceTarget={reuseTarget.current} close={() => { const expected = reuseTarget.current; reuseTarget.current = undefined; setReuse(undefined); focusEditor(expected) }} />)}
  </section>
}
