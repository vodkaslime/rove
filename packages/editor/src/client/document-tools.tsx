import { useEditorMounted } from './editor-portal.js'
import { createPortal } from 'react-dom'
import { DocumentWritingToolbar } from './document-writing-toolbar.js'
import { writePassageLink } from './passage-clipboard.js'
import { useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import { closeHistory } from 'prosemirror-history'
import { formatKeyboardShortcut } from '@blocknote/core'
import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu, SideMenuExtension, SuggestionMenu } from '@blocknote/core/extensions'
import { blockTypeSelectItems, BlockColorsItem, DragHandleMenu, FormattingToolbarController, getDefaultReactSlashMenuItems,
  SideMenu, SideMenuController, SuggestionMenuController, TableColumnHeaderItem, TableRowHeaderItem, TableHandle, type TableHandleProps,
  useComponentsContext, useDictionary, useExtensionState } from '@blocknote/react'
import type { Translate } from '@rove/runtime/i18n'
import type { DocumentSession } from './documents.js'
import { fromEditorBlocks, toEditorBlocks, type DocumentEditor } from './document-blocks.js'
import { DocumentBlockArchive, duplicateBlocks, selectedRoots } from '../shared/block-operations.js'
import type { DocumentBlock } from '../shared/document.js'
import css from './document.module.css'
import { DocumentAppearance, DocumentMedia, DocumentSurface, documentSuggestionOptions } from './document-context.js'
import { EditorExtensionDialog, type ExtensionTargets } from './editor-extension-dialog.js'
import { nativeExtensionTarget } from './editor-extension-target.js'
import { editDocument } from '../shared/document-edits.js'
import { ReusableContentPicker } from './reusable-picker.js'
import type { EditorController } from './controller.js'
import { SaveReusable } from './document-reuse.js'
import { fragmentTarget, type FragmentTarget } from './document-reuse-actions.js'
import { SelectionAgent } from './document-agent-dialog.js'
import { arrangeColumns } from './document-columns.js'
import { columnType, createColumns } from '../shared/document-columns.js'
import { ReferencePicker } from './document-embed.js'
import { DocumentWebPaste } from './document-web.js'
import { BlockTransferDialog } from './document-block-transfer.js'
import type { DocumentRead } from '../shared/document-edits.js'
import { startDocumentDrag } from './document-drag.js'
import { DocumentTableCellHandle, DocumentTableHandles } from './document-table-controls.js'
import { CalloutIcon, DocumentFormatting } from './document-image-tools.js'

// Menu teardown and native dialog removal can restore their own prior focus.
// Resume editing after that commit so immediate typing and undo reach the page.
function returnToEditor(editor: DocumentEditor) {
  requestAnimationFrame(() => { if (editor.domElement?.isConnected) editor.focus() })
}

function selected(editor: DocumentEditor, id: string) {
  const selection = editor.getSelection()?.blocks
  return new Set(selection?.some(block => block.id === id) ? selection.map(block => block.id) : [id])
}

function duplicate(editor: DocumentEditor, archive: DocumentBlockArchive, id: string) {
  const canonical = fromEditorBlocks(editor.document as unknown as DocumentBlock[], archive.values())
  const roots = selectedRoots(canonical, selected(editor, id))
  if (!roots.length) return
  const copies = duplicateBlocks(roots)
  archive.remember(copies)
  const blocks = toEditorBlocks(copies) as Parameters<DocumentEditor['insertBlocks']>[0]
  const inserted = editor.insertBlocks(blocks, roots.at(-1)!.id, 'after')
  if (inserted.length === 1) editor.setTextCursorPosition(inserted[0]!.id, 'end')
  else editor.setSelection(inserted[0]!.id, inserted.at(-1)!.id)
  returnToEditor(editor)
}

function BlockMenu({ editor, archive, t, saveFragment, layoutError, transfer, suggest, copyLink, workspace }: { workspace: boolean; copyLink(id: string): void; editor: DocumentEditor; archive: DocumentBlockArchive; t: Translate; suggest(ids: string[]): void; saveFragment(ids: string[]): void; layoutError(message: string): void; transfer(kind: 'copy' | 'move', ids: string[]): void }) {
  const Components = useComponentsContext()!, dict = useDictionary()
  const block = useExtensionState(SideMenuExtension, { editor, selector: state => state?.block })
  if (!block) return null
  const move = (direction: -1 | 1) => {
    const selection = selected(editor, block.id)
    if (direction === -1) editor.moveBlocksUp(selection.size > 1 ? undefined : block.id)
    else editor.moveBlocksDown(selection.size > 1 ? undefined : block.id)
    returnToEditor(editor)
  }
  return <DragHandleMenu>
    {workspace && <Components.Generic.Menu.Item className="bn-menu-item" onClick={() => copyLink(block.id)}>{t('Copy link to passage')}</Components.Generic.Menu.Item>}
    <Components.Generic.Menu.Item className="bn-menu-item" onClick={() => suggest([...selected(editor, block.id)])}>{t('Suggest block changes')}</Components.Generic.Menu.Item>
    {block.type !== columnType && <Components.Generic.Menu.Item className="bn-menu-item" onClick={() => { try { arrangeColumns(editor, archive, selected(editor, block.id)); layoutError('') } catch (error) { layoutError(error instanceof Error ? error.message : String(error)) } }}>{t('Arrange in columns')}</Components.Generic.Menu.Item>}
    {workspace && <><Components.Generic.Menu.Item className="bn-menu-item" onClick={() => saveFragment([...selected(editor, block.id)])}>{t('Save as fragment')}</Components.Generic.Menu.Item>
    <Components.Generic.Menu.Item className="bn-menu-item" onClick={() => transfer('copy', [...selected(editor, block.id)])}>{t('Copy to document…')}</Components.Generic.Menu.Item>
    <Components.Generic.Menu.Item className="bn-menu-item" onClick={() => transfer('move', [...selected(editor, block.id)])}>{t('Move to document…')}</Components.Generic.Menu.Item></>}
    <Components.Generic.Menu.Item className="bn-menu-item" onClick={() => duplicate(editor, archive, block.id)}><span className={css.menuLabel}>{t('Duplicate block')}<kbd aria-hidden>{formatKeyboardShortcut('Mod+D', dict.generic.ctrl_shortcut)}</kbd></span></Components.Generic.Menu.Item>
    <Components.Generic.Menu.Item className="bn-menu-item" onClick={() => move(-1)}>{t('Move block up')}</Components.Generic.Menu.Item>
    <Components.Generic.Menu.Item className="bn-menu-item" onClick={() => move(1)}>{t('Move block down')}</Components.Generic.Menu.Item>
    <Components.Generic.Menu.Item className="bn-menu-item" onClick={() => { editor.removeBlocks([...selected(editor, block.id)]); returnToEditor(editor) }}>{dict.drag_handle.delete_menuitem}</Components.Generic.Menu.Item>
    <BlockColorsItem>{dict.drag_handle.colors_menuitem}</BlockColorsItem>
    <TableRowHeaderItem>{dict.drag_handle.header_row_menuitem}</TableRowHeaderItem>
    <TableColumnHeaderItem>{dict.drag_handle.header_column_menuitem}</TableColumnHeaderItem>
  </DragHandleMenu>
}

/** Extend the mature editor UI at its public menu/toolbar boundaries. */
export function DocumentTools({ source, editor, notes, archive, t, searching, documentId, language, suggest, toolbarHost }: { toolbarHost?: HTMLElement | null; suggest(ids: string[]): void; source: EditorController; editor: DocumentEditor; notes: DocumentSession; archive: DocumentBlockArchive; t: Translate; searching: boolean; documentId: string; language: string }) {
  const mounted = useEditorMounted(editor)
  const workspace = !notes.info.documentOnly
  const [fragment, setFragment] = useState<string[]>(), [picker, setPicker] = useState<FragmentTarget>()
  const [askingAgent, setAskingAgent] = useState(false)
  const [extensionTargets, setExtensionTargets] = useState<ExtensionTargets>()
  const extensions = useSyncExternalStore(notes.extensions.subscribe, notes.extensions.getSnapshot)
  const hasActions = extensions.some(item => item.workspaceId === notes.info.workspaceId && item.kind === 'action' && item.surfaces.includes('document'))
  const [reference, setReference] = useState(false)
  const [moduleError, setModuleError] = useState(false)
  const [layoutError, setLayoutError] = useState(''), [copied, setCopied] = useState(false)
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 2500); return () => clearTimeout(timer) }, [copied])
  const [transfer, setTransfer] = useState<{ source: DocumentRead; ids: string[]; kind: 'copy' | 'move' }>()
  const providers = useSyncExternalStore(notes.blockProviders.subscribe, notes.blockProviders.getSnapshot)
  const surface = useContext(DocumentSurface), appearance = useContext(DocumentAppearance), media = useContext(DocumentMedia)
  const panes = useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  const active = !!surface && panes.paneSlots[panes.activePane] === surface.slot && !panes.sourceSlots.includes(surface.slot) && panes.panes[panes.activePane] === documentId
  // These are component types consumed by the library, not ordinary render
  // callbacks. Stable identities keep open menus and their focus traps mounted
  // while autosave publishes a new document snapshot to the parent.
  const beginTransfer = useCallback((kind: 'copy' | 'move', ids: string[]) => {
    try { setTransfer({ source: notes.readDocument(documentId), ids, kind }) } catch (error) { setLayoutError(error instanceof Error ? error.message : String(error)) }
  }, [notes, documentId])
  const copyLink = useCallback((id: string) => {
    const epoch = notes.document(documentId)?.epoch, slot = surface?.slot
    const available = () => !!editor.domElement?.isConnected && epoch !== undefined && slot !== undefined && notes.canEditModuleBlock(documentId, epoch, slot)
    setLayoutError(''); setCopied(false)
    void notes.copyPassageLink(documentId, id, writePassageLink, available).then(() => {
      if (available()) { setCopied(true); returnToEditor(editor) }
    }).catch(error => { if (available()) setLayoutError(error instanceof Error ? error.message : String(error)) })
  }, [notes, documentId, editor, surface?.slot])
  const blockMenu = useCallback(() => <BlockMenu workspace={workspace} editor={editor} archive={archive} t={t} saveFragment={setFragment} layoutError={setLayoutError} transfer={beginTransfer} suggest={suggest} copyLink={copyLink} />, [editor, archive, t, beginTransfer, suggest, copyLink, workspace])
  const sideMenu = useCallback(() => <div style={{ display: 'contents' }} onDragStart={event => startDocumentDrag(notes, editor, event)}><SideMenu dragHandleMenu={blockMenu} /></div>, [blockMenu, notes, editor])
  const beginExtension = useCallback(() => {
    try { setExtensionTargets({ action: nativeExtensionTarget(notes, 'action', language, appearance.theme, editor) }) }
    catch (error) { setLayoutError(error instanceof Error ? error.message : String(error)) }
  }, [notes, language, appearance.theme, editor])
  const formattingToolbar = useCallback(() => <DocumentFormatting editor={editor} t={t} askAgent={workspace ? () => setAskingAgent(true) : undefined} extensions={hasActions ? beginExtension : undefined} />, [editor, t, hasActions, beginExtension, workspace])
  const tableHandle = useCallback((props: TableHandleProps) => <TableHandle {...props}><svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" role="img" aria-label={t(props.orientation === 'row' ? 'Row actions' : 'Column actions')}>
    {[5, 9, 13].map(y => <g key={y}><circle cx="6" cy={y} r="1" /><circle cx="12" cy={y} r="1" /></g>)}
  </svg></TableHandle>, [t])
  const items = useCallback((query: string) => filterSuggestionItems([...getDefaultReactSlashMenuItems(editor), ...([2, 3] as const).map(count => ({
    title: t(count === 2 ? 'Two columns' : 'Three columns'), subtext: t('Arrange text, images and blocks side by side.'), aliases: ['columns', 'layout', '分栏'], group: t('Writing'),
    onItemClick: () => {
      const block = createColumns([], count); archive.remember([block])
      editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
      insertOrUpdateBlockForSlashMenu(editor, toEditorBlocks([block])[0] as Parameters<typeof editor.insertBlocks>[0][number])
      editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
      requestAnimationFrame(() => { if (editor.domElement?.isConnected) { editor.setTextCursorPosition(block.children![0]!.children![0]!.id, 'start'); editor.focus() } })
    },
  })), ...(['bookmark', 'embed'] as const).map(display => ({
    title: t(display === 'bookmark' ? 'Web bookmark' : 'Embedded media'), subtext: t('Keep a web link with saved details or a supported player.'), aliases: display === 'bookmark' ? ['bookmark', 'url', '书签'] : ['embed', 'video', '嵌入'], group: t('Media'),
    onItemClick: () => { insertOrUpdateBlockForSlashMenu(editor, { type: 'webLink', props: { display } }) },
  })), {
    title: t('Math formula'), subtext: t('Write a formula using LaTeX.'), aliases: ['math', 'latex', 'equation', '公式'], group: t('Writing'),
    onItemClick: () => { insertOrUpdateBlockForSlashMenu(editor, { type: 'math' }) },
  }, {
    title: t('Inline formula'), subtext: t('Add a formula inside a sentence.'), aliases: ['inline math', '行内公式'], group: t('Writing'),
    onItemClick: () => { editor.insertInlineContent([{ type: 'roveInlineMath', props: { source: '' } }, ' ']) },
  }, {
    title: t('Mermaid diagram'), subtext: t('Write a diagram using Mermaid.'), aliases: ['mermaid', 'diagram', 'flowchart', '图表'], group: t('Writing'),
    onItemClick: () => { insertOrUpdateBlockForSlashMenu(editor, { type: 'mermaid' }) },
  }, ...(workspace ? [{
    title: t('Insert fragment'), subtext: t('Reuse saved blocks in this document.'), aliases: ['fragment', 'snippet'], group: t('Writing'),
    onItemClick: () => { setPicker(fragmentTarget(notes, language)) },
  }] : []), {
    title: t('Insert reference'), subtext: t('Link or embed a document, heading or block.'), aliases: ['embed', 'reference', 'transclusion', '引用', '嵌入'], group: t('Writing'),
    onItemClick: () => { setReference(true) },
  }, {
    title: t('Link to document'), subtext: t('Search a document by typing [[.'), aliases: ['link', 'note', '链接', '引用'], group: t('Writing'),
    onItemClick: () => { editor.getExtension(SuggestionMenu)?.openSuggestionMenu('[[', { deleteTriggerCharacter: false }) },
  }, {
    title: t('PDF attachment'), subtext: t('Keep a PDF with this document and open it in the reader.'), aliases: ['pdf', 'attachment', '附件'], group: t('Media'),
    onItemClick: () => { insertOrUpdateBlockForSlashMenu(editor, { type: 'file' }) },
  }, {
    title: t('Callout'), subtext: t('Highlight a note, tip or warning.'), aliases: ['callout', 'note', 'tip', 'warning', '提示', '说明', '警告'], group: t('Writing'), icon: <CalloutIcon width={18} height={18} />,
    onItemClick: () => { insertOrUpdateBlockForSlashMenu(editor, { type: 'callout' }) },
  }, ...providers.filter(info => info.workspaceId === notes.info.workspaceId).map(info => {
    const provider = notes.blockProviders.get(info.workspaceId, info.type)!
    return { title: info.label, subtext: info.description, aliases: [info.type], group: t('Module content'),
      onItemClick: () => {
        try {
          const state = notes.document(documentId)
          if (!surface || !state || !editor.isEditable || !notes.canEditModuleBlock(documentId, surface.epoch, surface.slot)) throw new Error('The document changed.')
          const anchor = editor.getTextCursorPosition().block.id
          const block = notes.blockProviders.create(provider, { workspaceId: notes.info.workspaceId, editorId: notes.info.workspaceId + ':' + (notes.info.identity ?? notes.info.name), documentId, language, theme: appearance.theme })
          if (!notes.canEditModuleBlock(documentId, surface.epoch, surface.slot) || notes.document(documentId)?.revision !== state.revision || editor.getTextCursorPosition().block.id !== anchor) throw new Error('The document changed.')
          notes.validateIncoming({ ...state.current, document: editDocument(state.current.document, [{ kind: 'insert', blocks: [block] }]) })
          archive.remember([block]); editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
          insertOrUpdateBlockForSlashMenu(editor, toEditorBlocks([block])[0] as Parameters<typeof editor.insertBlocks>[0][number])
          editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr)); setModuleError(false)
        } catch { setModuleError(true) }
      },
    }
  })], query), [editor, t, notes, language, providers, surface?.epoch, surface?.slot, appearance.theme, archive, documentId, workspace])
  useEffect(() => {
    const dom = editor.domElement
    const keydown = (event: KeyboardEvent) => {
      if (event.isComposing || !editor.isEditable || !(event.target instanceof Element) || !event.target.closest('.bn-editor')) return
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'd') {
        event.preventDefault(); event.stopPropagation(); duplicate(editor, archive, editor.getTextCursorPosition().block.id)
      }
    }
    dom?.addEventListener('keydown', keydown)
    return () => dom?.removeEventListener('keydown', keydown)
  }, [editor, archive])
  return <>
    <DocumentWebPaste editor={editor} notes={notes} />
    {toolbarHost && createPortal(<DocumentWritingToolbar editor={editor} t={t} disabled={!appearance.editable || searching}
      items={items('').filter(item => !blockTypeSelectItems(editor).some(type => type.name === item.title)).map((item, index) => ({ id: String(index), label: item.title, run: () => {
        if (!editor.isEditable) return
        editor.focus(); item.onItemClick()
      } }))} />, toolbarHost)}
    {copied && <p className={css.help} role="status">{t('Passage link copied.')}</p>}
    {layoutError && <div className={css.moduleError} role="alert">{t(layoutError as Parameters<typeof t>[0], {} as never)}<button type="button" onClick={() => setLayoutError('')}>{t('Dismiss')}</button></div>}
    {moduleError && <div className={css.moduleError} role="alert">{t('The module could not insert this content block.')}<button type="button" onClick={() => setModuleError(false)}>{t('Dismiss')}</button></div>}
    {mounted && <SuggestionMenuController triggerCharacter="/" getItems={async query => items(query)} floatingUIOptions={documentSuggestionOptions} shouldOpen={state => !state.selection.$from.parent.type.isInGroup('tableContent')} />}
    {mounted && <SideMenuController sideMenu={sideMenu} />}
    {mounted && active && !searching && <FormattingToolbarController formattingToolbar={formattingToolbar} floatingUIOptions={documentSuggestionOptions} />}
    <DocumentTableHandles tableHandle={tableHandle} tableCellHandle={DocumentTableCellHandle} />
    {fragment && <SaveReusable notes={notes} id={documentId} kind="fragment" selection={fragment} t={t} close={() => { setFragment(undefined); returnToEditor(editor) }} />}
    {transfer && <BlockTransferDialog {...transfer} editor={source} notes={notes} t={t} language={language} theme={appearance.theme} close={() => { setTransfer(undefined); returnToEditor(editor) }} />}
    {picker && <ReusableContentPicker notes={notes} editor={source} language={language} theme={appearance.theme} preview={path => media?.preview?.(path)} kind="fragment" t={t} destination={{ format: 'document', target: picker }} close={() => { setPicker(undefined); returnToEditor(editor) }} />}
    {askingAgent && <SelectionAgent editor={editor} notes={notes} documentId={documentId} language={language} t={t} close={() => { setAskingAgent(false); returnToEditor(editor) }} />}
    {extensionTargets && <EditorExtensionDialog notes={notes} targets={extensionTargets} t={t} language={language} theme={appearance.theme} previewAttachment={path => media?.preview?.(path)} close={() => { setExtensionTargets(undefined); returnToEditor(editor) }} />}
    {reference && <ReferencePicker notes={notes} editor={editor} archive={archive} documentId={documentId} t={t} close={() => { setReference(false); returnToEditor(editor) }} />}
  </>
}
