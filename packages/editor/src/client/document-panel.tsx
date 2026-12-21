import { useEditorMounted, useEditorPortal } from './editor-portal.js'
import writingCss from './writing-toolbar.module.css'
import { editorSearchId } from './application-search.js'
import type { ApplicationSearch } from '@rove/runtime/search'
import { PublicationDialog } from './document-publication-panel.js'
import { DocumentSharingDialog } from './document-sharing-panel.js'
import { documentSharingTarget, type DocumentSharingTarget } from './document-sharing-target.js'
import { DocumentClipboardProgress, DocumentClipboardFailure } from './document-clipboard-feedback.js'
import { DocumentBundlePanel } from './document-bundle-panel.js'
import type { ReadingPublication } from '../shared/document-publication.js'
import { LibraryMoveDialog, LibraryMoveRecoveryDialog, ExternalFolderRepairDialog } from './library-moves.js'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type MouseEvent as ReactMouseEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { TextSelection } from 'prosemirror-state'
import { DocumentComments } from './document-comments.js'
import { LivePresencePanel } from './live-presence-panel.js'
import { BlockNoteView } from '@blocknote/mantine'
import { FilePanelController, type FilePanelProps } from '@blocknote/react'
import { DocumentFilePanel } from './document-file-panel.js'
import { DocumentImages } from './document-image-tools.js'
import { EditorExtensionDialog, type ExtensionTargets } from './editor-extension-dialog.js'
import { markdownExtensionTarget, nativeExtensionTarget } from './editor-extension-target.js'
import { en, zh } from '@blocknote/core/locales'
import { PlaceholderExtension } from '@blocknote/core/extensions'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController, MissingMarkdownLink } from './controller.js'
import type { DocumentSession } from './documents.js'
import type { NoteRecord } from '../shared/document.js'
import { EditorPanel as SourceEditor } from './editor-panel.js'
import { EditorSettingsPanel } from './preferences-panel.js'
import { EditorSyncPanel, SyncIndicator } from './document-sync-panel.js'
import { FileError } from './file-error.js'
import { documentAsset } from '../shared/media.js'
import css from './document.module.css'
import { DocumentTranslation } from './document-blocks.js'
import { DocumentLibrary, DocumentSwitcher } from './document-library.js'
import { DocumentHistory } from './document-history.js'
import { DocumentLocation, DocumentTrashPanel, DocumentTrashSelection } from './document-files.js'
import { DocumentTools } from './document-tools.js'
import { DocumentAccessibleName } from './document-accessibility.js'
import { documentLibraryFolders, documentOutline } from '../shared/library.js'
import { libraryFileId, libraryFilePath, markdownFile } from '../shared/markdown-library.js'
import { activateLibrarySource, assertLibraryNavigation, openLibraryDocument, openLibraryLink } from './library-navigation.js'
import { DocumentSearch, type DocumentFindRequest } from './document-search.js'
import { DocumentEditors } from './document-editors.js'
import { hasPendingAttachments } from '../shared/document-attachments.js'
import { DocumentAppearance, DocumentMedia, DocumentSurface } from './document-context.js'
import { DocumentBacklinksPanel, DocumentLinkTools, type NavigateDocumentLink } from './document-links.js'
import { parseDocumentLink, type DocumentLink } from '../shared/document-links.js'
import { useDocumentPosition } from './document-position.js'
import { DocumentStatistics } from './document-statistics.js'
import { DocumentTransferPanel } from './document-transfer-panel.js'
import { MarkdownExportPanel } from './markdown-export-panel.js'
import { AttachmentLibraryPanel } from './attachment-library.js'
import { DocumentConflicts } from './document-conflicts.js'
import { DocumentSource } from './document-source.js'
import { DocumentReview } from './document-review.js'
import { SelectionResponse, SourceSelectionAgent } from './document-agent-dialog.js'
import { SourceSelectionControls, SourceSelectionReview } from './source-selection-ui.js'
import { DocumentMetadata } from './document-metadata.js'
import { EditorIcon } from './editor-icons.js'
import { onEditorTabsWheel, useEditorTabReveal } from './editor-tabs.js'
import { useEditorMenu } from './editor-menu.js'
import { SaveReusable } from './document-reuse.js'
import { ReusableContentPicker } from './reusable-picker.js'
import { fragmentTarget, type FragmentTarget } from './document-reuse-actions.js'
import { MarkdownReferenceViews } from './markdown-reference-views.js'
import { MarkdownPdfViews } from './markdown-pdf-views.js'
import { MarkdownWebViews } from './markdown-web.js'
import { editorFileDrop } from './file-drop.js'
import { BlockTransferDialog, BlockTransferHistory } from './document-block-transfer.js'
import { DocumentDragFeedback, revealDocumentLibrary, useDocumentDrop, useCanvasTransferReview, type LibraryTransfer } from './document-drag.js'

interface LinkJump extends DocumentLink { slot: number }

export function DocumentCanvas({ notes, current, epoch, slot, active, navigating, reading, source, language, theme, t, reveal, find, closeFind, previewAttachment, navigateLink, linkJump, finishLinkJump, headingActions }: { notes: DocumentSession; current: NoteRecord; epoch: number; slot: number; active: boolean; navigating: boolean; reading: boolean; source: EditorController; language: string; theme: 'dark' | 'light'; t: Translate; reveal: { current: ((id: string) => void) | undefined }; find?: DocumentFindRequest; closeFind(): void; previewAttachment(path: string): void; navigateLink: NavigateDocumentLink; linkJump?: LinkJump; finishLinkJump(request: LinkJump): void; headingActions?: ReactNode }) {
  const locale = language === 'zh' ? zh : en
  const view = useMemo(() => DocumentEditors.for(notes).get(current, epoch, language, slot), [current.document.id, epoch, notes, slot])
  const { editor, archive } = view
  const portalElements = useEditorPortal(editor), mounted = useEditorMounted(editor)
  const media = useMemo(() => ({ notes, preview: previewAttachment }), [notes, previewAttachment])
  const [, rerender] = useState(0)
  const area = useRef<HTMLDivElement>(null)
  useDocumentDrop(notes, editor, current.document.id, epoch, slot, area)
  const pointerFocus = useRef(false)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [suggestedBlocks, setSuggestedBlocks] = useState<string[]>()
  const [linkError, setLinkError] = useState('')
  useEffect(() => {
    const changed = editor.dictionary.placeholders !== locale.placeholders
    Object.assign(editor.dictionary, locale)
    // Upstream placeholders are captured in plugin-owned CSS at construction.
    // Replace only that extension so a language switch keeps the editor/history.
    if (changed) editor.replaceExtension('placeholder', PlaceholderExtension({ placeholders: locale.placeholders }))
    rerender(value => value + 1)
  }, [editor, locale])
  const navigated = useDocumentPosition(area, notes, current, view, slot)
  useEffect(() => {
    if (!active) return
    const jump = (id: string) => {
      if (!editor.getBlock(id)) return
      editor.setTextCursorPosition(id, 'start'); editor.focus()
      area.current?.querySelector('[data-id="' + CSS.escape(id) + '"]')?.scrollIntoView({ block: 'start', behavior: 'instant' })
      navigated(id)
    }
    reveal.current = jump
    return () => { if (reveal.current === jump) reveal.current = undefined }
  }, [editor, reveal, active, navigated])
  useEffect(() => {
    if (!linkJump?.blockId || linkJump.documentId !== current.document.id || linkJump.slot !== slot || navigating) return
    const frame = requestAnimationFrame(() => {
      const element = area.current?.querySelector<HTMLElement>('[data-id="' + CSS.escape(linkJump.blockId!) + '"]')
      if (!element || !editor.getBlock(linkJump.blockId!)) { setLinkError(t('The linked passage no longer exists.')); finishLinkJump(linkJump); return }
      setLinkError('')
      for (let parent: HTMLElement | null = element; parent && parent !== editor.domElement; parent = parent.parentElement)
        if (parent.matches('.bn-toggle-wrapper')) parent.querySelector<HTMLButtonElement>(':scope > .bn-toggle-button[aria-expanded="false"]')?.click()
      const position = editor.prosemirrorView.posAtDOM(element, 0)
      editor.transact(tr => tr.setSelection(TextSelection.near(tr.doc.resolve(position))).setMeta('addToHistory', false))
      editor.focus(); element.scrollIntoView({ block: 'center', inline: 'nearest' })
      navigated(linkJump.blockId)
      finishLinkJump(linkJump)
    })
    return () => cancelAnimationFrame(frame)
  }, [editor, current.document.id, linkJump, slot, navigating, t, finishLinkJump, navigated])
  const followLink = (event: ReactMouseEvent | ReactKeyboardEvent) => {
    // Discussion portals have their own editor and previews. React still bubbles
    // their events through this canvas, although their DOM lives outside it.
    if (!(event.target instanceof Node) || !area.current?.contains(event.target)) return
    if (event.type === 'keydown' && (event as ReactKeyboardEvent).key !== 'Enter') return
    if ('button' in event && event.button > 1) return
    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
    const href = anchor?.getAttribute('href') ?? ''
    if (href.startsWith('rove-asset:')) {
      event.preventDefault(); event.stopPropagation(); setLinkError('')
      try { const asset = documentAsset(href); if (asset) previewAttachment(asset.path) }
      catch (error) { setLinkError(error instanceof Error ? error.message : String(error)) }
      return
    }
    const target = anchor && parseDocumentLink(href)
    if (!target) return
    event.preventDefault(); event.stopPropagation(); setLinkError('')
    void navigateLink(target, slot, event.ctrlKey || event.metaKey || 'button' in event && event.button === 1).catch(error => setLinkError(error instanceof Error ? error.message : String(error)))
  }
  const [writingToolbar, setWritingToolbar] = useState<HTMLDivElement | null>(null)
  const preferences = useSyncExternalStore(source.subscribe, source.getSnapshot).settings.value
  const noteState = useSyncExternalStore(notes.subscribe, () => notes.document(current.document.id))
  const organizing = !noteState || noteState.organizing || noteState.loading || navigating
  const filePanel = useCallback((props: FilePanelProps) => <DocumentFilePanel {...props} notes={notes} />, [notes])
  return <>{!reading && <div className={writingCss.host} ref={setWritingToolbar} />}
  {find && <DocumentSearch editor={editor} archive={archive} request={find} close={closeFind} t={t} disabled={organizing} readOnly={reading} navigated={navigated} />}
  {linkError && <p role="alert" className={css.linkError}>{t(linkError as MessageKey, {} as never)}</p>}
  <div ref={area} className={css.page} data-reading={reading} onClickCapture={followLink} onAuxClickCapture={followLink} onKeyDownCapture={followLink}
    onPointerDownCapture={event => { if (area.current?.contains(event.target as Node)) pointerFocus.current = true }} onPointerUp={event => {
      pointerFocus.current = false
      // Chromium can focus the editor without restoring a DOM selection after
      // a noneditable block removes its focused form control. Recover only an
      // empty selection at the user's actual text click; retain native drags.
      if (event.button !== 0 || !(event.target instanceof Element) || !event.target.closest('.bn-inline-content')
        || event.target.closest('input, textarea, select, button, a[href], [contenteditable="false"]') || window.getSelection()?.rangeCount) return
      const view = editor.prosemirrorView, position = view.posAtCoords({ left: event.clientX, top: event.clientY })
      if (position) { view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(position.pos)))); view.focus() }
    }} onPointerCancel={() => { pointerFocus.current = false }} onFocusCapture={event => {
    // Native Tab/element focus does not restore ProseMirror's DOM selection.
    // Its public view focus method restores the retained caret without scrolling.
    if (event.target === editor.domElement && !pointerFocus.current) editor.prosemirrorView.focus()
  }} style={{ fontFamily: preferences.documentFontFamily ?? 'system-ui, sans-serif',
    fontSize: (preferences.documentFontSize ?? 16) + 'px', maxWidth: (preferences.documentWidth ?? 850) + 'px',
    '--rove-document-line-height': preferences.documentLineHeight ?? 1.65, '--rove-document-color': preferences.foreground || 'var(--dsw-alias-label-primary)',
    '--rove-document-background': preferences.background || 'var(--dsw-alias-bg-base)', color: preferences.foreground || undefined, background: preferences.background || undefined } as CSSProperties}>
    <div className={css.documentHeading}>
    <textarea className={css.title} rows={1} disabled={organizing} readOnly={reading} aria-label={t('Document title')} placeholder={t('Untitled')} value={current.document.title} maxLength={500} onChange={event => notes.update({ title: event.target.value.replace(/[\r\n]+/g, ' ') }, { id: current.document.id, epoch })} onKeyDown={event => {
      if (event.nativeEvent.isComposing || reading || event.key !== 'Enter') return
      event.preventDefault(); editor.focus()
    }} />
    <button className={css.commentsToggle} data-has-draft={!!notes.commentDraft(current.document.id, slot) || !!notes.otherCommentDraft(current.document.id, slot)} title={t(notes.commentDraft(current.document.id, slot) || notes.otherCommentDraft(current.document.id, slot) ? 'Saved comment draft' : 'Document comments')} aria-label={t('Document comments')} aria-expanded={commentsOpen} onClick={() => setCommentsOpen(value => !value)}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="M4 4h16v12H9l-5 4V4Z"/><path d="M8 8h8M8 12h5"/></svg></button>
    {headingActions}
    </div>
    <DocumentMetadata key={current.document.id} notes={notes} source={source} document={current.document} disabled={organizing || reading} t={t} />
    {current.document.reuse && <p className={css.reuseNotice}>{t(current.document.reuse === 'template' ? 'Template — changes here affect future documents only.' : 'Fragment — changes here affect future insertions only.')}</p>}
    {reading && <div className={css.readingNotice}><span>{t(noteState?.liveEditing?.role === 'read' ? 'Following live changes' : 'Reading mode')}</span>{noteState?.liveEditing?.role !== 'read' && <button onClick={() => notes.setReading(false, slot)}>{t('Edit document')}</button>}</div>}
    <DocumentSurface.Provider value={{ documentId: current.document.id, epoch, slot, language, mode: reading ? 'read' : 'edit' }}><DocumentAppearance.Provider value={{ theme, editable: !organizing && !reading }}><DocumentMedia.Provider value={media}><DocumentTranslation.Provider value={t}><DocumentImages editor={editor} notes={notes} t={t}><BlockNoteView className="rove-editor-ui" portalElements={portalElements} editor={editor} editable={!organizing && !reading} theme={theme} comments={false} slashMenu={false} sideMenu={false} formattingToolbar={false} linkToolbar={false} tableHandles={false} filePanel={false} data-document-editor>
      <DocumentAccessibleName label={t('Document content')} />
      {mounted && !reading && <FilePanelController filePanel={filePanel} />}
      {!reading && <DocumentTools toolbarHost={writingToolbar} suggest={setSuggestedBlocks} source={source} editor={editor} notes={notes} archive={archive} t={t} searching={!!find} documentId={current.document.id} language={language} />}
      <DocumentComments pendingBlocks={suggestedBlocks} consumeBlocks={() => setSuggestedBlocks(undefined)} editor={editor} notes={notes} documentId={current.document.id} epoch={epoch} slot={slot} open={commentsOpen} setOpen={setCommentsOpen} language={language} t={t} />
      <DocumentLinkTools editor={editor} notes={notes} t={t} slot={slot} navigate={navigateLink} previewAttachment={previewAttachment} readOnly={reading} />
    </BlockNoteView></DocumentImages></DocumentTranslation.Provider></DocumentMedia.Provider></DocumentAppearance.Provider></DocumentSurface.Provider>
  </div></>
}

export function DocumentPanel({ editor, t, language, theme, previewAttachment, applicationSearch }: { applicationSearch?: ApplicationSearch; language: string; theme: 'dark' | 'light'; editor: EditorController & { documents: DocumentSession }; t: Translate; previewAttachment(path: string): void }) {
  const notes = editor.documents, state = useSyncExternalStore(notes.subscribe, notes.getSnapshot), fileState = useSyncExternalStore(editor.subscribe, editor.getSnapshot)
  useEffect(() => editor.presentationTheme(theme), [editor, theme])
  const [navigation, setNavigation] = useState(true), [panel, setPanel] = useState<'settings' | 'sync' | 'outline' | 'history' | 'trash' | 'backlinks' | 'statistics' | 'live'>(), [switcher, setSwitcher] = useState(false)
  const source = state.navigation.surface === 'source' || state.navigation.surface === undefined && !!libraryFilePath(state.navigation.trail[state.navigation.cursor] ?? '')
  const setSource = (value: boolean) => {
    notes.selectSurface(value ? 'source' : 'document')
    if (value) {
      const state = notes.getSnapshot(), slot = state.paneSlots[state.activePane]!
      editor.prepareSourcePane(slot, editor.getSnapshot().documentId); editor.activateSourcePane(slot)
    }
  }
  const [sourceToolbar, setSourceToolbar] = useState<HTMLDivElement | null>(null), [closeSource, setCloseSource] = useState<string>()
  const restoring = useRef(true), travelling = useRef(false)
  const [linkJump, setLinkJump] = useState<LinkJump>()
  const [linkError, setLinkError] = useState('')
  const [missingLink, setMissingLink] = useState<MissingMarkdownLink>()
  const [transfer, setTransfer] = useState<'import' | 'export'>()
  const [publications, setPublications] = useState(false), [publicationReview, setPublicationReview] = useState<ReadingPublication>()
  const [sharing, setSharing] = useState<{ target?: DocumentSharingTarget }>()
  const [blockTransfers, setBlockTransfers] = useState(false)
  const [extensionTargets, setExtensionTargets] = useState<ExtensionTargets>()
  const extensions = useSyncExternalStore(notes.extensions.subscribe, notes.extensions.getSnapshot)
  const hasExtensions = (surface: 'document' | 'markdown', kinds: string[]) => extensions.some(item => item.workspaceId === notes.info.workspaceId && item.surfaces.includes(surface) && kinds.includes(item.kind))
  const openExtensions = (kind: 'action' | 'document') => {
    try {
      const targets: ExtensionTargets = {}
      const reading = source ? fileState.reading : state.reading[state.paneSlots[state.activePane]!] === true
      for (const value of kind === 'action' ? ['action'] as const : !reading ? ['transform', 'exporter'] as const : ['exporter'] as const) {
        if (!hasExtensions(source ? 'markdown' : 'document', [value])) continue
        targets[value] = source ? markdownExtensionTarget(editor, value, language, theme) : nativeExtensionTarget(notes, value, language, theme)
      }
      if (!Object.keys(targets).length) throw new Error('This editor extension is no longer available.')
      setExtensionTargets(targets)
    } catch (error) { setError(error instanceof Error ? error.message : String(error)) }
  }
  const [attachments, setAttachments] = useState(false), [attachmentPath, setAttachmentPath] = useState<string>()
  useEffect(() => editor.navigateResources(path => { setAttachmentPath(path); setAttachments(true) }), [editor])
  const finishLinkJump = useCallback((request: LinkJump) => setLinkJump(current => current === request ? undefined : current), [])
  const navigateLink = useCallback<NavigateDocumentLink>(async (target, slot, otherPane) => {
    setLinkError(''); setMissingLink(undefined)
    const result = await openLibraryLink(notes, editor, target, slot, otherPane)
    setSource(result.mode === 'source'); setPanel(undefined)
    if (result.mode === 'source') { try { editor.revealMarkdown(target.blockId, target.passage) } catch (error) { setLinkError(error instanceof Error ? error.message : String(error)) } }
    else if (result.slot !== undefined) setLinkJump(target.blockId ? { ...target, slot: result.slot } : undefined)
  }, [notes, editor])
  useEffect(() => editor.navigateLinks(target => navigateLink(target, notes.getSnapshot().paneSlots[notes.getSnapshot().activePane]!), (message, missing) => { setLinkError(message); setMissingLink(missing) },
    href => { window.open(href, '_blank', 'noopener,noreferrer') }), [editor, notes, navigateLink])
  const [narrow, setNarrow] = useState(true), [narrowNavigation, setNarrowNavigation] = useState(false)
  const [compactInspector, setCompactInspector] = useState(true)
  const [find, setFind] = useState<DocumentFindRequest>()
  const [folder, setFolder] = useState(''), [location, setLocation] = useState<'move' | 'folder'>()
  const [error, setError] = useState(''), [confirmReload, setConfirmReload] = useState(false)
  const [conflicts, setConflicts] = useState<string>()
  const [markdownExport, setMarkdownExport] = useState(false)
  const [documentSource, setDocumentSource] = useState<string>()
  const [libraryTransfer, setLibraryTransfer] = useState<LibraryTransfer>()
  useCanvasTransferReview(notes, setLibraryTransfer)
  const [reviewDocument, setReviewDocument] = useState<string>()
  const proposals = useSyncExternalStore(notes.proposals.subscribe, notes.proposals.getSnapshot)
  const agentRequests = useSyncExternalStore(notes.agent.subscribe, notes.agent.getSnapshot)
  const selectionRequest = agentRequests.find(request => request.documentId === state.current?.document.id)
  const [selectionResponse, setSelectionResponse] = useState<string>()
  const response = agentRequests.find(request => request.id === selectionResponse)
  const sourceRequest = agentRequests.find(request => request.documentId === fileState.documentId)
  const [askSource, setAskSource] = useState(false), [reviewSource, setReviewSource] = useState<string>()
  const sourceReview = agentRequests.find(request => request.id === reviewSource && request.source?.phase === 'pending')
  const pendingProposals = proposals.filter(proposal => proposal.target.documentId === state.current?.document.id)
  const proposalUndo = state.current && state.documents[state.current.document.id]?.proposalUndo
  const proposalRedo = state.current && state.documents[state.current.document.id]?.proposalRedo
  const historyUndo = state.current && state.documents[state.current.document.id]?.historyUndo
  const [savingReusable, setSavingReusable] = useState<{ id: string; kind: 'template' | 'fragment' }>()
  const [templatePicker, setTemplatePicker] = useState(false), [fragmentPicker, setFragmentPicker] = useState<FragmentTarget>()
  const [trashSelection, setTrashSelection] = useState<string[]>()
  const [moveSelection, setMoveSelection] = useState<string[]>(), [moveRecovery, setMoveRecovery] = useState(false)
  const [moveFolder, setMoveFolder] = useState<string>(), [repairFolder, setRepairFolder] = useState(false)
  useEffect(() => { setError(''); setConfirmReload(false) }, [state.current?.document.id])
  const workspace = useRef<HTMLElement>(null), compact = useRef(true)
  const libraryToggle = useRef<HTMLButtonElement>(null)
  const focusLibraryOnOpen = useRef(true)
  const dismissLibrary = () => { setNarrowNavigation(false); focusLibraryOnOpen.current = true; libraryToggle.current?.focus() }
  const reveal = useRef<((id: string) => void) | undefined>(undefined)
  const confirmation = useRef<HTMLDialogElement>(null)
  const menu = useRef<HTMLDetailsElement>(null)
  const floatingMenu = useEditorMenu(menu)
  const tablist = useRef<HTMLDivElement>(null), panelId = useId()
  useEditorTabReveal(tablist, source + ':' + state.current?.document.id + ':' + fileState.documentId + ':' + fileState.documents.map(tab => tab.id + tab.path).join('|') + state.openDocuments.map(tab => tab.id + tab.title + tab.pinned).join('|'))
  const closeMenu = () => { if (menu.current) menu.current.open = false }
  const closePane = (index: number) => {
    const count = notes.getSnapshot().panes.length
    notes.closePane(index)
    if (notes.getSnapshot().navigation.surface === 'source') editor.activateSourcePane(notes.getSnapshot().paneSlots[0]!)
    if (notes.getSnapshot().panes.length === count) return
    requestAnimationFrame(() => {
      const pane = workspace.current?.querySelector<HTMLElement>('[data-document-pane][data-active=true]')
      // Return to the surviving view without resetting its reading position or
      // replacing the editor that owns its selection and undo history.
      const target = pane?.querySelector<HTMLElement>('.cm-content, .bn-editor[contenteditable=true]') ?? pane?.querySelector<HTMLElement>('textarea, button')
      target?.focus({ preventScroll: true })
    })
  }
  const pendingState = (id: string | undefined) => {
    const document = id ? state.documents[id] : undefined
    return document?.error ? 'Document needs attention' : document?.uploading ? 'Uploading…'
      : document?.saving ? 'Saving…' : id && state.sourceDrafts[id] ? 'Source draft pending'
      : document?.dirty ? 'Changes pending' : undefined
  }
  useEffect(() => {
    const navigation = notes.getSnapshot().navigation, lastFile = libraryFilePath(navigation.trail[navigation.cursor] ?? '')
    const restoreSource = navigation.surface === 'source' || navigation.surface === undefined && !!lastFile
    void notes.initialize().then(async () => {
      if (!restoreSource || notes.getSnapshot().navigation.surface !== navigation.surface) return
      // The file controller owns its active buffer, including Save As and unnamed
      // drafts. A historical library path must never replace that selection.
      const retained = editor.getSnapshot()
      if (navigation.surface === undefined && !retained.path && !retained.dirty && retained.documents.length === 1 && lastFile) await editor.open(lastFile)
      setSource(true)
      const current = editor.getSnapshot()
      if (current.path) notes.visitFile(current.path, current.text)
    }).catch(error => setError(String(error))).finally(() => { restoring.current = false })
  }, [notes, editor])
  useEffect(() => { if (source && fileState.path && !fileState.busy && !restoring.current && !travelling.current) notes.visitFile(fileState.path, fileState.text) }, [source, fileState.path, fileState.busy, notes])
  useEffect(() => notes.observe(), [notes])
  useLayoutEffect(() => {
    const area = workspace.current
    if (!area) return
    const measure = (width: number) => {
      // Docking briefly measures hidden or narrow panes. Responsive presentation
      // must not overwrite the user's wide-pane library preference.
      if (width <= 0) return
      setCompactInspector(width <= 1000)
      // Reserve 600px for one writing pane or 480px for each of two panes,
      // in addition to the existing 208px library. CSS follows this one decision.
      const narrow = width < 208 + (state.panes.length > 1 ? 480 * 2 : 600)
      if (narrow !== compact.current) {
        const hidesLibrary = narrow || !navigation
        if (hidesLibrary && area.querySelector('nav')?.contains(document.activeElement)) libraryToggle.current?.focus()
        setNarrow(narrow)
        if (narrow) setNarrowNavigation(false)
      }
      compact.current = narrow
    }
    // Measure before paint so initial docking does not briefly expose a sidebar
    // that immediately disappears. The existing editor views stay mounted.
    measure(area.getBoundingClientRect().width)
    const observer = new ResizeObserver(([entry]) => measure(entry!.contentRect.width))
    observer.observe(area)
    return () => observer.disconnect()
  }, [state.panes.length, navigation])
  useEffect(() => { if (confirmReload) confirmation.current?.showModal() }, [confirmReload])
  const run = async (action: () => unknown) => { setError(''); try { await action() } catch (error) { setError(error instanceof Error ? error.message : String(error)) } }
  const documentFolder = state.folders.includes(folder) ? folder : state.libraryFolders[0]!
  const folders = useMemo(() => documentLibraryFolders(state.folders, state.markdown), [state.folders, state.markdown])
  const markdownFolder = folders.includes(folder) ? folder : state.libraryFolders[0]!
  useEffect(() => { if (folder && !folders.includes(folder)) setFolder('') }, [folders, folder])
  const focusActiveWritingPane = () => requestAnimationFrame(() => {
    const pane = workspace.current?.querySelector<HTMLElement>('[data-document-pane][data-active=true]')
    // Navigation belongs to its destination pane, including native/source
    // mixtures and two views of the same source file.
    const target = pane?.querySelector<HTMLElement>('.cm-content, .bn-editor')
      ?? pane?.querySelector<HTMLElement>('textarea')
    target?.focus()
  })
  const create = () => void run(async () => {
    closeMenu(); assertLibraryNavigation(notes, editor); await notes.create(t('Untitled'), documentFolder)
    if (folder && folder !== documentFolder) setFolder(documentFolder)
    setSource(false); setPanel(undefined); if (compact.current) setNarrowNavigation(false); focusActiveWritingPane()
  })
  const createMarkdown = () => void run(async () => {
    closeMenu(); assertLibraryNavigation(notes, editor)
    try {
      activateLibrarySource(notes, editor)
      await editor.newMarkdown(t('Untitled'), markdownFolder)
      setSource(true); setPanel(undefined)
      if (compact.current) setNarrowNavigation(false)
      notes.visitFile(editor.getSnapshot().path, editor.getSnapshot().text)
      focusActiveWritingPane()
    } finally { await notes.refresh() }
  })
  const newMarkdown = source && markdownFile(fileState.path)
  const createLabel = newMarkdown ? 'New Markdown note' : 'New document'
  const markdownCreationTitle = t('New Markdown note in {folder}', { folder: markdownFolder === '.' ? t('Workspace root') : markdownFolder })
  const nativeCreationTitle = t('New document in {folder}', { folder: documentFolder })
  const headings = useMemo(() => documentOutline(state.current?.document.blocks ?? []), [state.current?.document.blocks])
  const openFile = async (path: string) => {
    activateLibrarySource(notes, editor)
    await editor.open(path)
    const current = editor.getSnapshot()
    if (current.path !== path) throw new Error(current.error || 'The file could not be opened. Your current document is retained.')
    setSource(true); setPanel(undefined)
    return true
  }
  const open = (path: string, focusWriting = false) => { if (compact.current) setNarrowNavigation(false); void run(async () => {
    const mode = await openLibraryDocument(notes, editor, path)
    setSource(mode === 'source'); if (mode === 'source') setPanel(undefined)
    if (focusWriting && compact.current) focusActiveWritingPane()
  }) }
  const travel = async (direction: -1 | 1) => {
    assertLibraryNavigation(notes, editor)
    travelling.current = true
    try { await notes.travel(direction, openFile); const nav = notes.getSnapshot().navigation; setSource(!!libraryFilePath(nav.trail[nav.cursor] ?? '')) }
    finally { travelling.current = false }
  }
  const fileTabTitle = (path: string) => {
    if (!path) return t('Untitled')
    const name = path.split('/').at(-1)!
    return fileState.documents.filter(tab => tab.path.split('/').at(-1) === name).length > 1 ? name + ' · ' + (path.split('/').slice(0, -1).join('/') || '.') : name
  }
  const nativeTabTitle = (tab: typeof state.openDocuments[number]) => {
    const title = tab.title || t('Untitled'), peers = state.openDocuments.filter(other => (other.title || t('Untitled')) === title)
    if (peers.length < 2) return title
    const parent = tab.path.split('/').slice(0, -1).join('/')
    return title + ' · ' + (peers.filter(other => other.path.split('/').slice(0, -1).join('/') === parent).length > 1 ? tab.path : parent)
  }
  const activeId = source ? libraryFileId(fileState.path) : state.current?.document.id
  const attachmentAction = <button onClick={() => { closeMenu(); setAttachmentPath(undefined); setAttachments(true) }}>{t('Document attachments')}</button>
  const publicationAction = <button onClick={() => { closeMenu(); setPublications(true) }}>{t('Reading links')}</button>
  const sharingAction = <button onClick={() => { closeMenu(); setSharing({ target: documentSharingTarget(editor, source, language) }) }}>{t('Share document')}</button>
  const trashAction = <><button onClick={() => { closeMenu(); setRepairFolder(true) }}>{t('Repair moved-folder links')}</button><button onClick={() => { closeMenu(); setPanel(panel === 'trash' ? undefined : 'trash') }}>{t('Document Trash')}</button><button onClick={() => { closeMenu(); setMoveRecovery(true) }}>{t('File move recovery')}</button></>
  const sharedActions = <>
    <button disabled={state.loading || fileState.busy} onClick={() => {
      const current = notes.getSnapshot(), id = editor.getSnapshot().documentId
      const slot = notes.showSource(current.paneSlots[current.activePane]!, true)
      editor.prepareSourcePane(slot, id); editor.activateSourcePane(slot)
      requestAnimationFrame(() => workspace.current?.querySelector<HTMLElement>('[data-document-pane="' + slot + '"] .cm-content')?.focus())
    }}>{t('Open in other pane')}</button>
    <button disabled={state.panes.length > 1 || state.loading || fileState.busy} onClick={() => { closeMenu(); notes.split() }}>{t('Split editor')}</button>
    {state.panes.length > 1 && <button disabled={state.pendingPane !== undefined || fileState.busy} onClick={() => { closeMenu(); closePane(state.activePane) }}>{t('Close editor pane')}</button>}
    <button className={css.compactMenuAction} disabled={state.loading || fileState.busy} onClick={() => setSwitcher(true)}>{t('Switch document')}</button>
    <button disabled={state.loading || fileState.busy} onClick={() => setTransfer('import')}>{t('Import document')}</button>
    {source && fileState.language === 'markdown' && <button disabled={!fileState.path || fileState.busy || fileState.conflict} onClick={() => setMarkdownExport(true)}>{t('Export document')}</button>}
    {source && fileState.language === 'markdown' && <button disabled={fileState.reading || fileState.from === fileState.to || fileState.busy || fileState.conflict} onClick={() => setAskSource(true)}>{t('Ask Agent about selection')}</button>}
    {source && fileState.language === 'markdown' && hasExtensions('markdown', ['action']) && <button disabled={fileState.reading || fileState.from === fileState.to || fileState.busy || fileState.conflict} onClick={() => openExtensions('action')}>{t('Selection extensions')}</button>}
    {source && fileState.language === 'markdown' && hasExtensions('markdown', fileState.reading ? ['exporter'] : ['transform', 'exporter']) && <button disabled={fileState.busy || fileState.conflict} onClick={() => openExtensions('document')}>{t('Document extensions')}</button>}
    {sharingAction}{publicationAction}
    {attachmentAction}
    {trashAction}
    <button onClick={() => { closeMenu(); setBlockTransfers(true) }}>{t('Block transfers')}</button>
    {source && fileState.language === 'markdown' && fileState.path && <button disabled={fileState.busy} onClick={() => { closeMenu(); setTrashSelection([fileState.path]) }}>{t('Move to Trash')}</button>}
    <button disabled={!notes.canTravel(-1)} onClick={() => void run(() => travel(-1))}>{t('Previous document')}</button>
    <button disabled={!notes.canTravel(1)} onClick={() => void run(() => travel(1))}>{t('Next document')}</button>
    {activeId && notes.libraryEntries().some(note => note.id === activeId) && <button onClick={() => notes.toggleFavorite(activeId)}>{t(state.navigation.favorites.includes(activeId) ? 'Remove from favorites' : 'Add to favorites')}</button>}
    <button title={nativeCreationTitle} onClick={create}>{t('New document')}</button>
    <button title={markdownCreationTitle} disabled={state.loading || fileState.busy} onClick={createMarkdown}>{t('New Markdown note')}</button>
    <button onClick={() => void notes.refresh()}>{t('Refresh library')}</button>
    {source && fileState.language === 'markdown' && fileState.path && <button onClick={() => setPanel(panel === 'backlinks' ? undefined : 'backlinks')}>{t('Backlinks')}</button>}
  </>
  const nativePane = state.sourceSlots.includes(state.paneSlots[state.activePane]!) ? 1 - state.activePane : state.activePane
  const nativeLive = state.current ? state.documents[state.current.document.id]?.liveEditing : undefined
  const activeClipboard = state.current ? state.documents[state.current.document.id]?.clipboard : undefined
  const primaryClipboard = activeClipboard?.owner === undefined ? activeClipboard : undefined
  const nativeReading = state.reading[state.paneSlots[nativePane]!] === true || nativeLive?.role === 'read'
  const reading = source ? fileState.reading : nativeReading
  const inspectorHidesLibrary = compactInspector && panel && panel !== 'history' && panel !== 'settings'
  const libraryVisible = (narrow ? narrowNavigation : navigation) && !inspectorHidesLibrary
  const openHistory = () => { closeMenu(); void run(async () => { await notes.flush(); if (notes.getSnapshot().dirty) throw new Error('Save the current document before opening its history.'); setPanel('history') }) }
  const nativeStatus = state.current && <footer className={css.documentStatus}>
      <span className={css.saveState} role="status">{state.documents[state.current.document.id]?.uploading ? t('Uploading…') : state.saving ? t('Saving…') : state.sourceDrafts[state.current.document.id] ? t('Source draft pending') : state.dirty ? t('Changes pending') : t(nativeReading ? 'Reading mode' : 'Saved locally')}</span>
      {!source && <DocumentDragFeedback notes={notes} t={t} />}
      <span className={css.statusPath} title={state.current.path}>{state.current.path}</span>
      {nativeLive && <button onClick={() => setPanel('live')}>{t(nativeLive.error ? 'Live editing needs attention' : 'Live editing')}</button>}
      <SyncIndicator editor={editor} t={t} open={() => setPanel('sync')} />
      <DocumentClipboardProgress clipboard={primaryClipboard} t={t} />
      {selectionRequest && (selectionRequest.phase !== 'ready' || !selectionRequest.proposalId || selectionRequest.explanation) && <span className={css.selectionStatus}>
        {['starting', 'waiting'].includes(selectionRequest.phase) ? <span role="status">{t('Agent is working…')}</span>
          : selectionRequest.phase === 'error' ? <button onClick={() => setSelectionResponse(selectionRequest.id)}>{t('Selection request needs attention')}</button>
          : (!selectionRequest.proposalId || selectionRequest.explanation) && <button onClick={() => setSelectionResponse(selectionRequest.id)}>{t('Read Agent response')}</button>}
        <button aria-label={t('Dismiss selection request')} title={t('Dismiss this request. Manage Agent execution in the conversation.')} onClick={() => void notes.agent.dismiss(selectionRequest.id)}>×</button>
      </span>}
      {pendingProposals.length > 0 && <button className={css.proposalStatus} onClick={() => setReviewDocument(state.current!.document.id)}>{t('Review changes ({count})', { count: pendingProposals.length })}</button>}
      {historyUndo?.revision === state.revision && !state.conflict && <button className={css.proposalStatus} disabled={state.saving || state.loading} onClick={() => void run(() => notes.undoHistory(state.current!.document.id, state.revision))}>{t('Undo restoration')}</button>}
      {proposalUndo?.revision === state.revision && !state.conflict && <button className={css.proposalStatus} disabled={state.saving || state.loading} onClick={() => void run(() => notes.undoDocumentEdit({ instanceId: notes.instanceId, documentId: state.current!.document.id, epoch: state.epoch, revision: state.revision, proposalId: proposalUndo!.proposalId }))}>{t('Undo accepted changes')}</button>}
      {proposalRedo?.revision === state.revision && !state.conflict && <button className={css.proposalStatus} disabled={state.saving || state.loading} onClick={() => void run(() => notes.undoDocumentEdit({ instanceId: notes.instanceId, documentId: state.current!.document.id, epoch: state.epoch, revision: state.revision, proposalId: proposalRedo!.proposalId }, () => true, true))}>{t('Redo accepted changes')}</button>}
    </footer>
  useEffect(() => {
    if (!workspace.current || !applicationSearch) return
    const id = editorSearchId(editor)
    return applicationSearch.bindView({ id, providerIds: [id], workspaceRoot: editor.info.root, element: workspace.current, label: () => t('Text editor'),
      advanced: () => { if (source) editor.find(); else setFind({ mode: 'find' }) } })
  }, [applicationSearch, editor, source, t])
  return <section data-application-editor={editorSearchId(editor)} ref={workspace} className={css.workspace} data-library-overlay={narrow} {...editorFileDrop} aria-label={t(source ? 'Text editor' : 'Document editor')} onKeyDown={event => {
    if (event.nativeEvent.isComposing || event.target instanceof Element && event.target.closest('dialog')) return
    if (!source && state.current && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && ['f', 'h'].includes(event.key.toLowerCase())) {
      event.preventDefault(); event.stopPropagation(); setFind({ mode: !reading && event.key.toLowerCase() === 'h' ? 'replace' : 'find' })
    }
    if (!source && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); event.stopPropagation(); void notes.flush() }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') { event.preventDefault(); event.stopPropagation(); setSwitcher(true) }
    if (event.altKey && ['ArrowLeft', 'ArrowRight'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); void run(() => travel(event.key === 'ArrowLeft' ? -1 : 1)) }
  }}>
    <header className={css.toolbar} data-editor-toolbar>
      <button ref={libraryToggle} className={css.compact} aria-label={t('Toggle document library')} title={t('Documents')} aria-expanded={!!libraryVisible} onDragEnter={event => {
        if (!narrow || libraryVisible || state.loading || fileState.busy) return
        revealDocumentLibrary(notes, event.nativeEvent, () => {
          focusLibraryOnOpen.current = false; setPanel(undefined); setNarrowNavigation(true)
          return () => { setNarrowNavigation(false); focusLibraryOnOpen.current = true }
        })
      }} onClick={() => {
        focusLibraryOnOpen.current = true
        if (inspectorHidesLibrary) { setPanel(undefined); if (compact.current) setNarrowNavigation(true); else setNavigation(true) }
        else if (compact.current) setNarrowNavigation(value => !value)
        else setNavigation(value => !value)
      }}><EditorIcon name="library" /></button>
      <button className={css.compact} data-editor-secondary aria-label={t('Switch document')} title={t('Switch document (Ctrl/⌘ P)')} disabled={state.loading || fileState.busy} onClick={() => setSwitcher(true)}><EditorIcon name="search" /></button>
      <div ref={tablist} className={css.documentTabs} role="tablist" aria-label={t('Open documents')} onWheel={onEditorTabsWheel}>
        {[...state.openDocuments].sort((a, b) => Number(b.pinned) - Number(a.pinned)).map(tab => <div className={css.documentTab} key={tab.id} data-selected={!source && tab.id === state.current?.document.id}>
          <button role="tab" id={panelId + '-' + tab.id} aria-controls={state.panes.flatMap((id, index) => id === tab.id && !state.sourceSlots.includes(state.paneSlots[index]!) && !(state.panes.length === 1 && source) ? [panelId + '-pane-' + index] : []).join(' ') || undefined} aria-selected={!source && tab.id === state.current?.document.id} tabIndex={!source && tab.id === state.current?.document.id ? 0 : -1} title={[tab.title || t('Untitled'), tab.path, pendingState(tab.id) && t(pendingState(tab.id)!), tab.error].filter(Boolean).join('\n')} aria-disabled={state.loading || fileState.busy} onClick={() => { if (!state.loading && !fileState.busy) open(tab.path) }} onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
            event.preventDefault(); event.stopPropagation()
            if (state.loading || fileState.busy) return
            const tabs = [...event.currentTarget.closest('[role=tablist]')!.querySelectorAll<HTMLButtonElement>('[role=tab]')]
            const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (tabs.indexOf(event.currentTarget) + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
            tabs[index]?.focus(); tabs[index]?.click()
          }}>{tab.error ? <span aria-label={t('Document needs attention')}>! </span> : state.documents[tab.id]?.uploading ? <span aria-label={t('Uploading…')}>↑ </span> : state.documents[tab.id]?.saving ? <span aria-label={t('Saving…')}>… </span> : null}{tab.pinned && <span aria-label={t('Pinned document')}>⌖ </span>}<span className={css.tabLabel}>{tab.title || t('Untitled')}</span>{nativeTabTitle(tab) !== (tab.title || t('Untitled')) && <span className={css.tabLocation}>{nativeTabTitle(tab).slice((tab.title || t('Untitled')).length)}</span>}</button>
          {!tab.pinned && <button className={css.closeTab} aria-label={t('Close document {name}', { name: nativeTabTitle(tab) })} disabled={state.loading} onClick={() => void run(async () => {
            try { await notes.closeDocument(tab.id) }
            catch (error) { await notes.open(tab.path); throw error }
          })}>×</button>}
        </div>)}
        {fileState.documents.filter(tab => tab.path || tab.dirty || source && tab.id === fileState.documentId).map(tab => <div className={css.documentTab} key={'file:' + tab.id} data-selected={source && tab.id === fileState.documentId}>
          <button role="tab" aria-selected={source && tab.id === fileState.documentId} tabIndex={source && tab.id === fileState.documentId ? 0 : -1} title={tab.path || t('Untitled')} aria-disabled={fileState.busy || state.loading} onClick={() => { if (state.loading || fileState.busy) return; activateLibrarySource(notes, editor, tab.id); setPanel(undefined); setSource(true); if (tab.path) notes.visitFile(tab.path, editor.getSnapshot().text) }} onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
            event.preventDefault(); event.stopPropagation()
            if (state.loading || fileState.busy) return
            const buttons = [...event.currentTarget.closest('[role=tablist]')!.querySelectorAll<HTMLButtonElement>('[role=tab]')]
            const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (buttons.indexOf(event.currentTarget) + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
            buttons[index]?.focus(); buttons[index]?.click()
          }}>{tab.dirty && (!fileState.autoSave || !tab.path) && <span aria-label={t('Unsaved changes')}>· </span>}{fileTabTitle(tab.path)}</button>
          <button className={css.closeTab} disabled={fileState.busy} aria-label={t('Close document {name}', { name: tab.path || t('Untitled') })} onClick={() => { setSource(true); setCloseSource(tab.id) }}>×</button>
        </div>)}
      </div>
      <button className={css.compact} aria-label={t(createLabel)} title={newMarkdown ? markdownCreationTitle : nativeCreationTitle} disabled={state.loading || fileState.busy} onClick={newMarkdown ? createMarkdown : create}><EditorIcon name="plus" /></button>
      <div ref={setSourceToolbar} className={css.sourceActions} hidden={!source} />
      {!source && <details ref={menu} onToggle={floatingMenu.onToggle} onKeyDownCapture={floatingMenu.onKeyDownCapture} className={css.actions} onKeyDown={event => { if (event.key === 'Escape') { closeMenu(); event.currentTarget.querySelector('summary')?.focus() } }}><summary aria-label={t('Document actions')} title={t('Document actions')}><EditorIcon name="more" /></summary><div {...floatingMenu.panel}>
        <button className={css.compactMenuAction} disabled={state.loading || fileState.busy} onClick={() => { closeMenu(); setSwitcher(true) }}>{t('Switch document')}</button>
        <button disabled={state.loading || !notes.canTravel(-1)} onClick={() => { closeMenu(); void run(() => travel(-1)) }}>{t('Previous document')}</button>
        <button disabled={state.loading || !notes.canTravel(1)} onClick={() => { closeMenu(); void run(() => travel(1)) }}>{t('Next document')}</button>
        {state.current && <button aria-pressed={state.navigation.favorites.includes(state.current.document.id)} onClick={() => { closeMenu(); notes.toggleFavorite(state.current!.document.id) }}>{t(state.navigation.favorites.includes(state.current.document.id) ? 'Remove from favorites' : 'Add to favorites')}</button>}
        <button disabled={state.loading} onClick={() => { closeMenu(); setTemplatePicker(true) }}>{t('New from template')}</button>
        <button title={markdownCreationTitle} disabled={state.loading || fileState.busy} onClick={createMarkdown}>{t('New Markdown note')}</button>
        <button disabled={!state.current || state.loading || reading} onClick={() => { closeMenu(); void run(() => setFragmentPicker(fragmentTarget(notes, language))) }}>{t('Insert fragment')}</button>
        <button disabled={!state.current || state.loading} onClick={() => { closeMenu(); setSavingReusable({ id: state.current!.document.id, kind: 'template' }) }}>{t('Save as template')}</button>
        <button disabled={state.loading} onClick={() => { closeMenu(); setTransfer('import') }}>{t('Import document')}</button>
        <button disabled={!state.current || state.loading} onClick={() => { closeMenu(); setTransfer('export') }}>{t('Export document')}</button>
        {hasExtensions('document', reading ? ['exporter'] : ['transform', 'exporter']) && <button disabled={!state.current || state.loading} onClick={() => { closeMenu(); openExtensions('document') }}>{t('Document extensions')}</button>}
        {sharingAction}{publicationAction}
    {attachmentAction}
        <button disabled={!state.current || state.loading || reading || !!nativeLive} onClick={() => { closeMenu(); setDocumentSource(state.current!.document.id) }}>{t('Edit document source')}</button>
        {pendingProposals.length > 0 && <button onClick={() => { closeMenu(); setReviewDocument(state.current!.document.id) }}>{t('Review proposed changes')}</button>}
        <button disabled={!state.current} onClick={() => { closeMenu(); notes.setReading(!reading) }} aria-pressed={reading}>{t(reading ? 'Edit document' : 'Reading mode')}</button>
        {state.current && <button onClick={() => { closeMenu(); setPanel('live') }}>{t('Live editing')}</button>}
        <button disabled={!state.current} onClick={() => { closeMenu(); setPanel(panel === 'statistics' ? undefined : 'statistics') }}>{t('Document statistics')}</button>
        <button disabled={!state.current} onClick={() => { closeMenu(); setFind({ mode: reading ? 'find' : 'replace' }) }}>{t(reading ? 'Find in document' : 'Find and replace')}</button>
        <button disabled={!state.current} onClick={() => { closeMenu(); notes.togglePinned(state.current!.document.id) }}>{state.openDocuments.find(tab => tab.id === state.current?.document.id)?.pinned ? t('Unpin document') : t('Pin document')}</button>
        <button disabled={state.panes.length > 1} onClick={() => { closeMenu(); notes.split() }}>{t('Split editor')}</button>
        <button disabled={!state.current || state.loading} onClick={() => { closeMenu(); notes.showInOtherPane() }}>{t('Open in other pane')}</button>
        {state.panes.length > 1 && <button disabled={state.pendingPane !== undefined} onClick={() => { closeMenu(); closePane(state.activePane) }}>{t('Close editor pane')}</button>}
        <button disabled={!state.current} onClick={() => { closeMenu(); setPanel(panel === 'outline' ? undefined : 'outline') }}>{t('Document outline')}</button>
        <button disabled={!state.current} onClick={() => { closeMenu(); setPanel(panel === 'backlinks' ? undefined : 'backlinks') }}>{t('Backlinks')}</button>
        <button disabled={!state.current} onClick={openHistory}>{t('Version history')}</button>
        <button disabled={!state.current} onClick={() => { closeMenu(); void run(() => notes.saveCopy(state.current!.document.title + ' (' + t('Copy') + ')')) }}>{t('Duplicate document')}</button>
        <button disabled={!state.current || state.loading} onClick={() => { closeMenu(); setLocation('move') }}>{t('Move or rename document')}</button>
        <button disabled={!state.current || state.loading} onClick={() => { closeMenu(); void run(async () => { await notes.relocate(); setPanel('trash') }) }}>{t('Move to Trash')}</button>
        {trashAction}
        <button onClick={() => { closeMenu(); setBlockTransfers(true) }}>{t('Block transfers')}</button>
        <button onClick={() => { closeMenu(); setPanel(panel === 'settings' ? undefined : 'settings'); setSource(false) }}>{t('Editor settings')}</button>
        <button onClick={() => { closeMenu(); setSource(true) }}>{t('Open source editor')}</button>
        <button onClick={() => { closeMenu(); void notes.refresh() }}>{t('Refresh library')}</button>
      </div></details>}
    </header>
    {linkError && <div className={missingLink ? css.missingLink : css.error} role={missingLink ? 'status' : 'alert'} data-document-link-error>
      <span>{t(linkError as MessageKey, {} as never)}{missingLink && <small>{missingLink.path}</small>}</span>
      {missingLink && <button disabled={fileState.busy} onClick={() => void editor.createMissingMarkdown(missingLink).then(() => notes.refresh()).catch(error => { setLinkError(error instanceof Error ? error.message : String(error)); setMissingLink(undefined) })}>{t('Create and open note')}</button>}
      <button aria-label={t('Close')} onClick={() => { setLinkError(''); setMissingLink(undefined) }}>×</button>
    </div>}
    <div className={css.body}>
      {narrow && libraryVisible && <button tabIndex={-1} className={css.libraryBackdrop} aria-label={t('Dismiss document library')} onClick={dismissLibrary} />}
      <DocumentLibrary notes={notes} definitions={fileState.settings.value.propertyDefinitions} t={t} onTransfer={setLibraryTransfer} hidden={!libraryVisible} focusOnOpen={focusLibraryOnOpen.current} onDismiss={narrow ? dismissLibrary : undefined} disabled={state.loading || fileState.busy} onOpen={path => open(path, true)} activePath={source ? fileState.path : state.current?.path} folder={folder} onFolder={setFolder} newFolder={() => setLocation('folder')} onTrash={() => { setPanel('trash'); if (compact.current) setNarrowNavigation(false) }} onTrashSelection={setTrashSelection} onMoveSelection={setMoveSelection} onMoveFolder={setMoveFolder} />
      <div className={css.panes} data-split={state.panes.length > 1}>
        {state.panes.map((id, index) => {
          const slot = state.paneSlots[index]!, sourcePane = state.sourceSlots.includes(slot) || state.panes.length === 1 && source, paneFile = editor.getPaneSnapshot(slot), activeSource = source && state.activePane === index
          if (sourcePane) return <section key={slot} className={`${css.documentPane} ${css.sourcePane}`} data-document-pane={slot} data-source-pane data-active={state.activePane === index} inert={fileState.busy && !activeSource} role="group" aria-label={index === 0 ? t('First editor pane') : t('Second editor pane')} onFocusCapture={event => { if (!(event.target instanceof Element && event.target.closest('[data-close-document-pane]'))) { editor.activateSourcePane(slot); notes.activatePane(index) } }} onPointerDownCapture={event => { if (!(event.target instanceof Element && event.target.closest('[data-close-document-pane]'))) { editor.activateSourcePane(slot); notes.activatePane(index) } }}>
            {state.panes.length > 1 && <header className={css.sourcePaneHeading}><span title={paneFile.path}>{fileTabTitle(paneFile.path)}</span><button data-close-document-pane className={css.closeTab} aria-label={t('Close editor pane')} title={t('Close editor pane')} disabled={state.pendingPane !== undefined || fileState.busy} onClick={() => closePane(index)}>×</button></header>}
            <SourceEditor editor={editor} slot={slot} active={activeSource} t={t} recoverMoves={() => setMoveRecovery(true)} reusableContext={{ notes, language, theme, preview: previewAttachment }} embedded toolbarHost={activeSource ? sourceToolbar : undefined} extraActions={sharedActions} extraStatus={<>{activeSource && <DocumentDragFeedback notes={notes} t={t} />}{activeSource && <SourceSelectionControls editor={editor} agent={notes.agent} result={sourceRequest} t={t} extensions={hasExtensions('markdown', ['action']) ? () => openExtensions('action') : undefined} ask={() => setAskSource(true)} review={() => setReviewSource(sourceRequest!.id)} response={() => setSelectionResponse(sourceRequest!.id)} />}</>} closeRequest={activeSource ? closeSource : undefined} closedRequest={() => setCloseSource(undefined)} />
          </section>
          const document = id ? state.documents[id] : undefined, pending = pendingState(id)
          const activate = (target: EventTarget) => {
            // Closing an inactive pane must not first change its error footer and
            // move the close button between pointerdown and click.
            if (!(target instanceof Element && target.closest('[data-close-document-pane]'))) notes.activatePane(index)
          }
          const controls = state.panes.length > 1 && <div className={css.paneControls}>
            <span className={css.paneState} role="status" aria-label={document?.current.document.title || t('Untitled')} title={pending ? t(pending) : undefined} data-error={!!document?.error}>
              <span aria-hidden="true">{document?.error ? '!' : document?.uploading ? '↑' : pending ? '·' : ''}</span>
              <span className={css.statusText}>{pending ? t(pending) : document ? t('Saved locally') : ''}</span>
            </span>
            <button data-close-document-pane aria-label={t('Close editor pane')} title={t('Close editor pane')} disabled={state.pendingPane !== undefined} onClick={() => closePane(index)}>×</button>
          </div>
          return <section key={state.paneSlots[index]} className={css.documentPane} data-document-pane={state.paneSlots[index]} data-active={state.activePane === index} role="group" aria-label={index === 0 ? t('First editor pane') : t('Second editor pane')} onFocusCapture={event => activate(event.target)} onPointerDownCapture={event => activate(event.target)}>
          <div className={css.discussionLayout} data-document-discussion-layout>
          <div className={css.canvas} data-document-writing-surface id={panelId + '-pane-' + index} role={document ? 'tabpanel' : undefined} aria-labelledby={document ? panelId + '-' + document.current.document.id : undefined}>
            {document ? <DocumentCanvas key={document.current.document.id + ':' + document.epoch} epoch={document.epoch} slot={state.paneSlots[index]!} active={state.activePane === index} navigating={state.pendingPane === index} reading={state.reading[state.paneSlots[index]!] === true || document.liveEditing?.role === 'read'} notes={notes} current={document.current} source={editor} language={language} theme={theme} t={t} reveal={reveal} find={state.activePane === index ? find : undefined} closeFind={() => setFind(undefined)} previewAttachment={previewAttachment} navigateLink={navigateLink} linkJump={linkJump} finishLinkJump={finishLinkJump} headingActions={controls} /> : <div className={css.empty}>
              <div className={css.documentHeading}><strong>{state.panes.length > 1 ? t('Choose a document') : t('A place for your thoughts and working notes.')}</strong>{controls}</div>
              <p>{state.panes.length > 1 ? t('Open a document from the library or switcher, or start a new one here.') : t('Write, paste an image, or type / to add a block. Documents save to this workspace automatically.')}</p>
              <button title={nativeCreationTitle} disabled={state.loading} onClick={create}>{t('New document')}</button>
              {state.panes.length > 1 && <button onClick={() => setSwitcher(true)}>{t('Switch document')}</button>}
            </div>}
          </div>
          </div>
          {state.sourceSlots.length > 0 && nativeStatus}
        </section> })}
      </div>
      {(source || state.sourceSlots.length > 0) && <><MarkdownWebViews editor={editor} t={t} /><MarkdownPdfViews editor={editor} notes={notes} t={t} /><MarkdownReferenceViews editor={editor} notes={notes} t={t} language={language} theme={theme} preview={previewAttachment} /></>}
      {!source && panel === 'settings' && <EditorSettingsPanel editor={editor} t={t} document opener={menu.current?.querySelector('summary')} close={() => setPanel(undefined)} />}
      {!source && panel === 'sync' && <EditorSyncPanel editor={editor} t={t} close={() => setPanel(undefined)} />}
      {!source && panel === 'live' && state.current && <aside className={css.settings} aria-label={t('Live editing')}>
        <header><strong>{t('Live editing')}</strong><button aria-label={t('Close document panel')} onClick={() => setPanel(undefined)}>×</button></header>
        <p className={css.help}>{t('Edit this document together from clients connected to the same workspace Host. Changes save locally as you type.')}</p>
        <p className={css.help}>{t('Requires existing workspace access. This does not create a public link or invite a guest.')}</p>
        <LivePresencePanel t={t} session={nativeLive} />
        {nativeLive ? <>
          <p role="status">{t(nativeLive.error ? 'Live editing needs attention' : nativeLive.role === 'read' ? 'Following live changes' : 'Live editing connected')}</p>
          {nativeLive.error && <><FileError detail={nativeLive.error} t={t} /><p className={css.help}>{t('Your draft is kept on this device. Retry the connection, or leave to compare with the saved file.')}</p></>}
          {nativeLive.error && <button disabled={state.loading} onClick={() => void run(() => notes.retryLiveBlocks(state.current!.document.id))}>{t('Retry connection')}</button>}
          <button disabled={state.loading} onClick={() => void run(() => notes.leaveLiveBlocks(state.current!.document.id))}>{t('Leave live editing')}</button>
        </> : <>
          <button disabled={state.loading || state.conflict} onClick={() => void run(() => DocumentEditors.for(notes).joinLive(state.current!.document.id, 'write', language))}>{t('Join live editing')}</button>
          <button disabled={state.loading || state.conflict} onClick={() => void run(() => DocumentEditors.for(notes).joinLive(state.current!.document.id, 'read', language))}>{t('Follow live changes')}</button>
        </>}
      </aside>}
      {!source && panel === 'outline' && <aside className={css.settings} aria-label={t('Document outline')}><header><strong>{t('Document outline')}</strong><button aria-label={t('Close document panel')} onClick={() => setPanel(undefined)}>×</button></header>
        <nav className={css.outline} aria-label={t('Headings')}>{headings.map(heading => <button key={heading.id} style={{ paddingInlineStart: 8 + (heading.level - 1) * 14 }} onClick={() => { reveal.current?.(heading.id); setPanel(undefined) }}>{heading.title || t('Untitled heading')}</button>)}</nav>
        {!headings.length && <p className={css.help}>{t('Add headings to navigate this document.')}</p>}
      </aside>}
      {!source && panel === 'statistics' && state.current && <DocumentStatistics document={state.current.document} t={t} language={language} close={() => setPanel(undefined)} />}
      {!source && panel === 'history' && state.current && <DocumentHistory key={state.current.document.id} notes={notes} t={t} language={language} theme={theme} previewAttachment={previewAttachment} close={() => setPanel(undefined)} />}
      {panel === 'backlinks' && activeId && <DocumentBacklinksPanel key={activeId} id={activeId} sourceVersion={source ? fileState.saving + ':' + fileState.dirty : undefined} notes={notes} t={t} close={() => setPanel(undefined)} navigate={navigateLink} />}
      {panel === 'trash' && <DocumentTrashPanel notes={notes} editor={editor} t={t} close={() => setPanel(undefined)} opened={async (path, kind) => { if (kind === 'markdown' && path) { await editor.open(path); setSource(true) } else setSource(false) }} />}
    </div>
    {state.sourceSlots.length === 0 && !source && nativeStatus}
    {error && <div className={css.error} role="alert"><FileError detail={error} t={t} /><button onClick={() => setError('')}>{t('Dismiss')}</button></div>}
    {!source && state.error && <div className={css.error} role="alert"><FileError detail={state.error} t={t} />
      <button onClick={() => void notes.flush()} disabled={state.conflict || state.saving}>{t('Retry save')}</button>
      {state.conflict && state.current && <button onClick={() => setConflicts(state.current!.document.id)}>{t('Review disk version')}</button>}
      {state.current && <button onClick={() => void run(() => notes.saveCopy(state.current!.document.title + ' (' + t('Copy') + ')'))}>{t('Save a separate copy')}</button>}
    </div>}
    {state.anyDirty && !state.allDurable && <p className={css.error} role="alert">{t(Object.keys(state.commentDrafts).length ? 'Pending changes, including private comment drafts, are not saved for recovery. Keep this window open.' : 'Pending changes cannot be recovered after closing this window. Keep it open until the document saves, or save a separate copy.')}</p>}
    {state.current && <DocumentClipboardFailure clipboard={primaryClipboard} t={t} dismiss={() => notes.clearClipboard(state.current!.document.id)} />}
    {state.current && state.documents[state.current.document.id]?.uploadError && <p className={css.error} role="alert">{hasPendingAttachments(state.current.document.blocks) || Object.values(state.commentDrafts).some(draft => draft.documentId === state.current!.document.id && draft.blockSuggestion && hasPendingAttachments(draft.blockSuggestion.blocks)) ? <>{t('The uploaded attachment is retained. Retry importing it.')} <button onClick={() => void notes.retryAttachments()}>{t('Retry attachment import')}</button></> : t('The attachment could not be uploaded. Select the file again.')}</p>}
    {state.panes.some(id => id && state.documents[id]?.recovery) && <p className={css.recovery}>{t('Recovered pending document changes from this device.')}</p>}
    {state.current && state.documents[state.current.document.id]?.mergeUndo?.revision === state.revision && !state.conflict && <p className={css.recovery} role="status">{t('External changes merged.')} <button disabled={state.saving || state.loading} onClick={() => void run(() => notes.undoMerge(state.current!.document.id))}>{t('Undo merge')}</button></p>}
    {state.current && state.sourceDrafts[state.current.document.id] && <p className={css.recovery} role="status">{t('This document has a retained source draft.')} <button onClick={() => setDocumentSource(state.current!.document.id)}>{t('Resume source editing')}</button></p>}
    {state.current && state.documents[state.current.document.id]?.sourceUndo?.revision === state.revision && !state.conflict && <p className={css.recovery} role="status">{t('Document source applied.')} <button disabled={state.saving || state.loading} onClick={() => void run(() => notes.undoSource(state.current!.document.id))}>{t('Undo source changes')}</button></p>}
    {documentSource && <DocumentSource notes={notes} editor={editor} id={documentSource} t={t} close={() => setDocumentSource(undefined)} />}
    {libraryTransfer && <BlockTransferDialog {...libraryTransfer} notes={notes} editor={editor} t={t} language={language} theme={theme} close={() => {
      setLibraryTransfer(undefined)
      requestAnimationFrame(() => workspace.current?.querySelector<HTMLElement>('.cm-content, [data-document-pane][data-active=true] .bn-editor')?.focus({ preventScroll: true }))
    }} />}
    {blockTransfers && <BlockTransferHistory notes={notes} t={t} close={() => setBlockTransfers(false)} />}
    {extensionTargets && <EditorExtensionDialog notes={notes} source={source ? editor : undefined} targets={extensionTargets} t={t} language={language} theme={theme} previewAttachment={previewAttachment} close={() => setExtensionTargets(undefined)} />}
    {reviewDocument && <DocumentReview notes={notes} id={reviewDocument} t={t} language={language} theme={theme} previewAttachment={previewAttachment} close={() => setReviewDocument(undefined)} />}
    {askSource && <SourceSelectionAgent editor={editor} notes={notes} language={language} t={t} close={() => setAskSource(false)} />}
    {sourceReview && <SourceSelectionReview editor={editor} agent={notes.agent} result={sourceReview} t={t} close={() => setReviewSource(undefined)} />}
    {response && <SelectionResponse result={response} t={t} close={() => setSelectionResponse(undefined)} />}
    {savingReusable && <SaveReusable notes={notes} id={savingReusable.id} kind={savingReusable.kind} t={t} close={() => setSavingReusable(undefined)} />}
    {templatePicker && <ReusableContentPicker notes={notes} editor={editor} language={language} theme={theme} preview={previewAttachment} kind="template" t={t} destination={{ format: 'document', folder: documentFolder }} close={() => setTemplatePicker(false)} />}
    {fragmentPicker && <ReusableContentPicker notes={notes} editor={editor} language={language} theme={theme} preview={previewAttachment} kind="fragment" t={t} destination={{ format: 'document', target: fragmentPicker }} close={() => setFragmentPicker(undefined)} />}
    {conflicts && <DocumentConflicts notes={notes} id={conflicts} t={t} close={() => setConflicts(undefined)} />}
    {switcher && <DocumentSwitcher notes={notes} t={t} close={() => setSwitcher(false)} open={open} />}
    {sharing && <DocumentSharingDialog notes={notes} target={sharing.target} t={t} close={() => setSharing(undefined)} />}
    {publications && <PublicationDialog notes={notes} t={t} close={() => setPublications(false)} review={async entry => {
      const mode = await openLibraryDocument(notes, editor, entry.source)
      setSource(mode === 'source'); setPublications(false); setPublicationReview(entry)
    }} />}
    {publicationReview && <DocumentBundlePanel notes={notes} editor={source ? editor : undefined} t={t} reading publication={publicationReview} back={() => { setPublicationReview(undefined); setPublications(true) }} close={() => setPublicationReview(undefined)} />}
    {transfer && <DocumentTransferPanel notes={notes} mode={transfer} folder={documentFolder} t={t} language={language} theme={theme} previewAttachment={previewAttachment} imported={path => {
      if (path) void run(async () => { const mode = await openLibraryDocument(notes, editor, path); setSource(mode === 'source'); setPanel(undefined) })
      else { setSource(false); setPanel(undefined) }
    }} close={() => setTransfer(undefined)} />}
    {markdownExport && <MarkdownExportPanel editor={editor} notes={notes} t={t} language={language} theme={theme} previewAttachment={previewAttachment} close={() => setMarkdownExport(false)} />}
    {moveSelection && <LibraryMoveDialog notes={notes} paths={moveSelection} t={t} close={() => setMoveSelection(undefined)} recover={() => { setMoveSelection(undefined); setMoveRecovery(true) }} />}
    {moveFolder && <LibraryMoveDialog notes={notes} from={moveFolder} editor={editor} t={t} completed={setFolder} close={() => setMoveFolder(undefined)} recover={() => { setMoveFolder(undefined); setMoveRecovery(true) }} />}
    {repairFolder && <ExternalFolderRepairDialog notes={notes} editor={editor} folder={folder} t={t} close={() => setRepairFolder(false)} recover={() => setMoveRecovery(true)} />}
    {moveRecovery && <LibraryMoveRecoveryDialog notes={notes} editor={editor} t={t} close={() => setMoveRecovery(false)} />}
    {trashSelection && <DocumentTrashSelection notes={notes} paths={trashSelection} t={t} close={() => setTrashSelection(undefined)} completed={() => { setTrashSelection(undefined); setPanel('trash') }} />}
    {attachments && <AttachmentLibraryPanel notes={notes} source={editor} currentId={activeId} selectedPath={attachmentPath} t={t} language={language} close={() => setAttachments(false)} preview={previewAttachment} open={async use => {
      if (libraryFilePath(use.documentId)) {
        await openLibraryDocument(notes, editor, use.path); setSource(true)
        if (editor.getSnapshot().path !== use.path) throw new Error('The linked document changed while opening. Try again.')
        if (use.passage) editor.revealMarkdown(undefined, use.passage)
        return
      }
      await notes.open(use.path); setSource(false)
      const current = notes.getSnapshot()
      if (current.current?.document.id !== use.documentId) throw new Error('The linked document changed while opening. Try again.')
      if (use.blockIds[0]) setLinkJump({ documentId: use.documentId, blockId: use.blockIds[0], slot: current.paneSlots[current.activePane]! })
    }} />}
    {location && <DocumentLocation notes={notes} t={t} folder={documentFolder} createFolder={location === 'folder'} close={() => setLocation(undefined)} created={setFolder} />}
    {confirmReload && <dialog ref={confirmation} className={css.dialog} aria-label={t('Reload the disk document?')} onCancel={() => setConfirmReload(false)}>
      <p>{t('Reloading discards this pending draft and opens the current local file. Copy any changes you want to keep first.')}</p>
      <button autoFocus onClick={() => setConfirmReload(false)}>{t('Keep editing')}</button><button onClick={() => { setConfirmReload(false); void run(() => notes.reloadDisk()) }}>{t('Reload from disk')}</button>
    </dialog>}
  </section>
}
