import { useEditorMenu } from './editor-menu.js'
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { BlockNoteEditor } from '@blocknote/core'
import { BlockNoteView } from '@blocknote/mantine'
import { en, zh } from '@blocknote/core/locales'
import { closeHistory } from 'prosemirror-history'
import { Selection } from 'prosemirror-state'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { createContentReference, readContentReference, referenceBlocks, resolveContentReference, type ReferenceScope, type ResolvedContentReference } from '../shared/document-embed.js'
import { documentText, type DocumentBlock, type NoteRecord, type NoteSummary, type Json } from '../shared/document.js'
import { documentLink } from '../shared/document-links.js'
import { duplicateBlocks } from '../shared/block-operations.js'
import { editDocument } from '../shared/document-edits.js'
import { DocumentAppearance, DocumentMedia, DocumentSurface, DocumentTranslation } from './document-context.js'
import { documentSchema, toEditorBlocks, type DocumentEditor } from './document-blocks.js'
import { DocumentReferenceSource } from './document-reference-source.js'
import type { DocumentSession } from './documents.js'
import type { DocumentBlockArchive } from '../shared/block-operations.js'
import { allowedDocumentHref } from './document-link-policy.js'
import css from './document.module.css'
import { updatePreservedBlock } from './document-block-step.js'
import { findDocumentBlock } from '../shared/document-attachments.js'
import { DocumentEditors } from './document-editors.js'

export function ReferencePreview({ blocks, notes, sourceId }: { blocks: DocumentBlock[]; notes: DocumentSession; sourceId: string }) {
  const surface = useContext(DocumentSurface)!, appearance = useContext(DocumentAppearance)
  const resources = useContext(DocumentMedia)?.notes ?? notes
  const editor = useMemo(() => {
    const schema = documentSchema(notes)
    return BlockNoteEditor.create({ schema, initialContent: (blocks.length ? toEditorBlocks(duplicateBlocks(blocks)) : undefined) as typeof schema.PartialBlock[] | undefined,
      dictionary: surface.language === 'zh' ? zh : en, links: { isValidLink: allowedDocumentHref }, resolveFileUrl: url => resources.resolveFileUrl(url).catch(() => '') })
  }, [blocks, notes, surface.language, resources])
  useEffect(() => () => editor.unmount(), [editor])
  return <DocumentSurface.Provider value={{ ...surface, documentId: sourceId, epoch: -1, mode: surface.mode === 'review' ? 'review' : 'read' }}><DocumentAppearance.Provider value={{ ...appearance, editable: false }}>
    <BlockNoteView editor={editor} editable={false} theme={appearance.theme} slashMenu={false} sideMenu={false} formattingToolbar={false} linkToolbar={false} tableHandles={false} filePanel={false} />
  </DocumentAppearance.Provider></DocumentSurface.Provider>
}

/** Rich, read-only transclusion. Refreshing the source never changes the owner's
 * document, selection or history; the insertion snapshot remains portable data.
 */
export function EmbeddedDocument({ block, notes, editor, payload }: { block: DocumentBlock; notes: DocumentSession; editor: BlockNoteEditor<any, any, any>; payload: string }) {
  const t = useContext(DocumentTranslation), surface = useContext(DocumentSurface)!
  const reference = useMemo(() => readContentReference(block), [block])
  const source = useMemo(() => DocumentReferenceSource.for(notes), [notes])
  const revision = useSyncExternalStore(source.subscribe, source.getSnapshot)
  const [resolved, setResolved] = useState<ResolvedContentReference>(), [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const alive = useMemo(() => ({ value: false }), [payload, surface.documentId, surface.epoch, surface.slot, surface.mode])
  useLayoutEffect(() => { alive.value = true; return () => { alive.value = false } }, [alive])
  const menu = useRef<HTMLDetailsElement>(null), floatingMenu = useEditorMenu(menu)
  const captured = surface.mode === 'review'
  useEffect(() => {
    let live = true
    const read = captured ? () => Promise.reject(new Error('Use captured content.')) : source.read
    void resolveContentReference(block, read, surface.documentId).then(value => {
      if (!live) return
      setResolved(previous => JSON.stringify(previous) === JSON.stringify(value) ? previous : value); setLoading(false)
    }).catch(() => { if (live) { setResolved({ blocks: [], title: reference.title, issues: ['invalid'] }); setLoading(false) } })
    return () => { live = false }
  }, [block, source, revision, surface.documentId, captured, reference.title])
  const statuses = resolved?.issues ?? []
  const editable = surface.mode === 'edit' && notes.canEditModuleBlock(surface.documentId, surface.epoch, surface.slot)
  const change = (detach: boolean) => {
    try {
      if (!alive.value || !editable || !editor.isEditable || !editor.domElement?.isConnected || !notes.canEditModuleBlock(surface.documentId, surface.epoch, surface.slot)
        || editor.getBlock(block.id)?.props.payload !== payload || !resolved || resolved.issues.some(issue => !detach || issue !== 'missing')) throw new Error('This content block changed or is no longer editable.')
      const state = notes.document(surface.documentId)!
      let focusId = block.id
      if (detach) {
        const children = findDocumentBlock(state.current.document.blocks, block.id)?.children ?? []
        const copies = duplicateBlocks([...resolved.blocks, ...children])
        if (!copies.length) copies.push({ id: crypto.randomUUID(), type: 'paragraph', content: [] })
        const replace = (rows: DocumentBlock[]): DocumentBlock[] => rows.flatMap(row => row.id === block.id ? copies : [{ ...row, ...(row.children ? { children: replace(row.children) } : {}) }])
        notes.validateIncoming({ ...state.current, document: { ...state.current.document, blocks: replace(state.current.document.blocks) } })
        DocumentEditors.for(notes).get(state.current, state.epoch, surface.language, surface.slot).archive.remember(copies)
        editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
        editor.replaceBlocks([block.id], toEditorBlocks(copies) as Parameters<typeof editor.replaceBlocks>[1])
        editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
        focusId = copies[0]!.id
      } else {
        const props = { ...block.props, title: resolved.title, snapshot: duplicateBlocks(resolved.blocks) as unknown as Json }
        const content = [{ type: 'text', text: resolved.title + '\n' + documentText(resolved.blocks), styles: {} }]
        const next = { ...block, props, content }; readContentReference(next)
        notes.validateIncoming({ ...state.current, document: editDocument(state.current.document, [{ kind: 'update', id: block.id, props, content }]) })
        updatePreservedBlock(editor, block.id, payload, JSON.stringify(next))
      }
      // The clicked menu is removed by this edit. Move the original editor's
      // selection to the changed block so focus and link previews do not remain
      // attached to an unrelated earlier link.
      let position: number | undefined
      editor.prosemirrorState.doc.descendants((node, offset) => { if (node.attrs.id === focusId) { position ??= offset + 1; return false } })
      if (position !== undefined) { const tr = editor.prosemirrorState.tr; editor.prosemirrorView.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(position))).setMeta('addToHistory', false)) }
      requestAnimationFrame(() => { if (editor.domElement?.isConnected) editor.prosemirrorView.focus() })
      setError('')
    } catch (error) { if (alive.value) setError(error instanceof Error ? error.message : String(error)) }
  }
  return <section className={css.reference} data-document-reference contentEditable={false} aria-label={t('Embedded content')}>
    <header><a href={documentLink(reference.target)} title={t('Open source passage')}>{resolved?.title || reference.title || t('Untitled')}</a><span>{t(captured ? 'Saved copy' : 'Linked content')}</span>
      {editable && <details ref={menu} onToggle={floatingMenu.onToggle} onKeyDownCapture={floatingMenu.onKeyDownCapture} className={css.referenceActions}><summary aria-label={t('Reference actions')} title={t('Reference actions')}>…</summary><div {...floatingMenu.panel}>
        <button disabled={!resolved || !!statuses.length} onClick={() => change(false)}>{t('Update saved copy')}</button>
        <button disabled={!resolved || statuses.some(issue => issue !== 'missing')} onClick={() => change(true)}>{t('Make independent copy')}</button>
      </div></details>}
    </header>
    {loading && <p role="status">{t('Loading document preview…')}</p>}
    {!captured && statuses.includes('missing') && <p role="status">{t('Source unavailable. Showing the saved copy.')}</p>}
    {statuses.includes('cycle') && <p role="status">{t('A circular reference was stopped.')}</p>}
    {statuses.includes('limit') && <p role="status">{t('This reference is too large to expand completely. Open its source.')}</p>}
    {statuses.includes('invalid') && <p role="status">{t('Invalid embedded reference.')}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {resolved && <ReferencePreview blocks={resolved.blocks} notes={notes} sourceId={reference.target.documentId} />}
  </section>
}

interface Insertion { epoch: number; revision: number; slot: number; anchor: string }
/** The same picker authors ordinary stable links and live document/section/block
 * embeds. Only original structured documents have stable block identities.
 */
export function ReferencePicker({ notes, editor, archive, documentId, t, close }: { notes: DocumentSession; editor: DocumentEditor; archive: DocumentBlockArchive; documentId: string; t: Translate; close(): void }) {
  const surface = useContext(DocumentSurface)!, dialog = useRef<HTMLDialogElement>(null)
  const [target] = useState<Insertion>(() => ({ epoch: surface.epoch, revision: notes.document(documentId)!.revision, slot: surface.slot, anchor: editor.getTextCursorPosition().block.id }))
  const [query, setQuery] = useState(''), [results, setResults] = useState<NoteSummary[]>([]), [record, setRecord] = useState<NoteRecord>()
  const [scope, setScope] = useState<ReferenceScope>('document'), [blockId, setBlockId] = useState(''), [mode, setMode] = useState<'embed' | 'link'>('embed')
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), request = useRef(0)
  useEffect(() => { dialog.current?.showModal(); return () => { request.current++ } }, [])
  useEffect(() => {
    let live = true
    const timer = setTimeout(() => { void notes.search({ text: query, match: 'title', limit: 50 }).then(value => {
      if (live) setResults(value.notes)
    }).catch(() => { if (live) setError('Document links could not be searched. Try again.') }) }, 120)
    return () => { live = false; clearTimeout(timer) }
  }, [notes, query])
  const choose = async (id: string) => {
    const token = ++request.current; setBusy(true); setError('')
    try { const value = await notes.resolveLink(id); if (token === request.current) { setRecord(value); setScope('document'); setBlockId('') } }
    catch (error) { if (token === request.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (token === request.current) setBusy(false) }
  }
  const choices = useMemo(() => {
    const rows: { block: DocumentBlock; depth: number }[] = []
    const walk = (blocks: DocumentBlock[], depth: number) => { for (const block of blocks) { rows.push({ block, depth }); if (block.children) walk(block.children, depth + 1) } }
    if (record) walk(record.document.blocks, 0)
    return rows
  }, [record])
  const insert = () => {
    try {
      const state = notes.document(documentId)
      if (!record || !state || state.epoch !== target.epoch || state.revision !== target.revision || !editor.isEditable || !editor.getBlock(target.anchor)
        || !notes.canEditModuleBlock(documentId, target.epoch, target.slot)) throw new Error('The insertion document changed. Open the reference picker again.')
      const link = { documentId: record.document.id, ...(scope === 'document' ? {} : { blockId }) }
      referenceBlocks(record, link, scope)
      if (mode === 'link') {
        const selected = choices.find(row => row.block.id === blockId)?.block
        const label = scope === 'document' ? record.document.title : documentText(selected ? [{ ...selected, children: [] }] : []).slice(0, 240) || record.document.title
        editor.setTextCursorPosition(target.anchor, 'end')
        editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
        editor.insertInlineContent([{ type: 'link', href: documentLink(link), content: [{ type: 'text', text: label || t('Untitled'), styles: {} }] }, ' '])
      } else {
        const block = createContentReference(record, link, scope)
        notes.validateIncoming({ ...state.current, document: editDocument(state.current.document, [{ kind: 'insert', blocks: [block] }]) })
        archive.remember([block]); editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
        editor.insertBlocks(toEditorBlocks([block]) as Parameters<typeof editor.insertBlocks>[0], target.anchor, 'after')
      }
      editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr)); close()
    } catch (error) { setError(error instanceof Error ? error.message : String(error)) }
  }
  return <dialog ref={dialog} className={`${css.reuseDialog} ${css.referenceDialog}`} aria-label={t('Insert reference')} onCancel={close}>
    <header><strong>{t('Insert reference')}</strong><button aria-label={t('Close document panel')} onClick={close}>×</button></header>
    {!record ? <><label>{t('Find source document')}<input autoFocus value={query} maxLength={1000} onChange={event => setQuery(event.target.value)} /></label>
      <nav aria-label={t('Source documents')}>{results.map(note => <button key={note.id} disabled={busy} onClick={() => void choose(note.id)}><strong>{note.title || t('Untitled')}</strong><small>{note.path}</small></button>)}</nav>
    </> : <><button className={css.referenceSource} onClick={() => setRecord(undefined)}>{record.document.title || t('Untitled')} · {t('Change source')}</button>
      <label>{t('Reference display')}<select aria-label={t('Reference display')} value={mode} onChange={event => setMode(event.target.value as 'embed' | 'link')}><option value="embed">{t('Embed content')}</option><option value="link">{t('Insert link')}</option></select></label>
      <label>{t('Reference scope')}<select aria-label={t('Reference scope')} value={scope} onChange={event => { setScope(event.target.value as ReferenceScope); setBlockId('') }}><option value="document">{t('Whole document')}</option><option value="section">{t('Heading and section')}</option><option value="block">{t('Single block')}</option></select></label>
      {scope !== 'document' && <label>{t('Source passage')}<select aria-label={t('Source passage')} value={blockId} onChange={event => setBlockId(event.target.value)}><option value="">{t('Choose a passage')}</option>{choices.filter(row => scope !== 'section' || row.block.type === 'heading').map(({ block, depth }) => <option key={block.id} value={block.id}>{'· '.repeat(Math.min(depth, 4)) + (documentText([{ ...block, children: [] }]).slice(0, 100) || block.type)}</option>)}</select></label>}
      <p className={css.help}>{t(mode === 'embed' ? 'Shows the source as read-only content. A saved copy is retained for unavailable sources and export.' : 'Opens the original document at the selected passage.')}</p>
      <footer><button disabled={scope !== 'document' && !blockId} onClick={insert}>{t(mode === 'embed' ? 'Embed content' : 'Insert link')}</button></footer>
    </>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </dialog>
}
