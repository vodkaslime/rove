import { useEditorMounted } from './editor-portal.js'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { DeleteLinkButton, LinkToolbar, LinkToolbarController, SuggestionMenuController, type LinkToolbarProps } from '@blocknote/react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { documentLink, parseDocumentLink, type DocumentLink, type DocumentBacklinks } from '../shared/document-links.js'
import { documentText, type NoteSummary } from '../shared/document.js'
import { libraryFilePath } from '../shared/markdown-library.js'
import type { LibraryNavigationTarget } from './library-navigation.js'
import type { DocumentSession } from './documents.js'
import type { DocumentEditor } from './document-blocks.js'
import css from './document.module.css'
import { documentSuggestionOptions } from './document-context.js'
import { documentAsset } from '../shared/media.js'

export type NavigateDocumentLink = (target: LibraryNavigationTarget, slot: number, otherPane?: boolean) => Promise<void>

function LinkPreview({ notes, target, t, open, toolbar, readOnly }: { notes: DocumentSession; target: DocumentLink; t: Translate; open(otherPane: boolean): Promise<void>; toolbar: LinkToolbarProps; readOnly: boolean }) {
  const [record, setRecord] = useState<NoteSummary>(), [error, setError] = useState(''), [attempt, retry] = useState(0), [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true; setRecord(undefined); setError('')
    void notes.resolveLibraryLink({ from: notes.getSnapshot().current?.path ?? libraryFilePath(target.documentId) ?? '', href: documentLink(target) }).then(value => {
      const pending = notes.document(target.documentId)
      if (live) setRecord(pending && (pending.dirty || pending.saving) ? { ...value.summary, title: pending.current.document.title, excerpt: documentText(pending.current.document.blocks).slice(0, 500) } : value.summary)
    }).catch(error => { if (live) setError(error instanceof Error ? error.message : String(error)) })
    return () => { live = false }
  }, [notes, target.documentId, attempt])
  const navigate = async (otherPane: boolean) => {
    setBusy(true)
    try { await open(otherPane); toolbar.setToolbarOpen?.(false) }
    catch (error) { setError(error instanceof Error ? error.message : String(error)) }
    finally { setBusy(false) }
  }
  return <section className={css.linkPreview} aria-label={t('Linked document')}>
    {record && <><strong>{record.title || t('Untitled')}</strong><p>{record.excerpt || t('This document is empty.')}</p><small>{record.path}</small></>}
    {!record && !error && <p role="status">{t('Loading document preview…')}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)} <button onClick={() => retry(value => value + 1)}>{t('Retry link')}</button></p>}
    <div><button disabled={busy || !record} onClick={() => void navigate(false)}>{t('Open document')}</button>{!libraryFilePath(target.documentId) && <button disabled={busy || !record} onClick={() => void navigate(true)}>{t('Open in other pane')}</button>}
      {!readOnly && <DeleteLinkButton range={toolbar.range} setToolbarOpen={toolbar.setToolbarOpen} />}
    </div>
  </section>
}

/** Extend the upstream link/suggestion controls; external links keep their toolbar. */
export function DocumentLinkTools({ editor, notes, t, slot, navigate, previewAttachment, readOnly = false }: { editor: DocumentEditor; notes: DocumentSession; t: Translate; slot: number; navigate: NavigateDocumentLink; previewAttachment(path: string): void; readOnly?: boolean }) {
  const mounted = useEditorMounted(editor)
  const [error, setError] = useState('')
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const create = useCallback(async (title: string) => {
    if (!editor.isEditable) return
    const layout = notes.getSnapshot(), id = layout.panes[layout.paneSlots.indexOf(slot)]
    if (!id) return
    const origin = notes.readDocument(id), selected = editor._tiptapEditor.state
    const parent = origin.path.slice(0, origin.path.lastIndexOf('/'))
    const folder = layout.libraryFolders.some(root => parent === root || parent.startsWith(root + '/')) ? parent : layout.libraryFolders[0]!
    try {
      const created = await notes.createLinkedDocument(title, folder)
      const current = editor._tiptapEditor.state
      if (!live.current || !editor.isEditable || !notes.canEditModuleBlock(id, origin.epoch, slot) || current.doc !== selected.doc || !current.selection.eq(selected.selection)) throw new Error('The new file was saved. Open it from the document library.')
      editor.insertInlineContent([{ type: 'link', href: documentLink({ documentId: created.document.id }), content: [{ type: 'text', text: title, styles: {} }] }, ' '])
    } catch (error) { if (live.current) setError(error instanceof Error ? error.message : String(error)) }
  }, [editor, notes, slot])
  const items = useCallback(async (query: string) => {
    setError('')
    try {
      const result = await notes.searchLibrary({ text: query.trim().slice(0, 1000), match: 'title', limit: 20 })
      const counts = new Map<string, number>()
      for (const note of result.notes) counts.set(note.title, (counts.get(note.title) ?? 0) + 1)
      const items = result.notes.map(note => ({ title: (note.title || t('Untitled')) + (counts.get(note.title)! > 1 ? ' · ' + note.path : ''), subtext: note.path, group: t('Documents'), aliases: [note.title], onItemClick: () => {
        if (!editor.isEditable) return
        editor.insertInlineContent([{ type: 'link', href: documentLink({ documentId: note.id }), content: [{ type: 'text', text: note.title || t('Untitled'), styles: {} }] }, ' '])
      } }))
      const title = query.trim()
      if (title && title.length <= 500 && !/[\x00-\x1f\[\]|]/.test(title) && !result.errors.length && !result.notes.some(note => note.title.toLocaleLowerCase() === title.toLocaleLowerCase())) items.push({
        title: t('Create note: {title}', { title }), subtext: t('Save a local document and insert its link.'), group: t('Documents'), aliases: [title], onItemClick: () => { void create(title) },
      })
      return items
    } catch { setError(t('Document links could not be searched. Try again.')); return [] }
  }, [notes, editor, t, create])
  const toolbar = useCallback((props: LinkToolbarProps) => {
    let asset: ReturnType<typeof documentAsset>
    try { asset = documentAsset(props.url) } catch { return null }
    if (asset) return <section className={css.linkPreview} aria-label={t('Attachment')}>
      <strong>{asset.name}</strong><div><button onClick={() => {
        try { previewAttachment(asset!.path); props.setToolbarOpen?.(false) }
        catch (error) { setError(error instanceof Error ? error.message : String(error)) }
      }}>{t('Preview attachment')}</button>{!readOnly && <DeleteLinkButton range={props.range} setToolbarOpen={props.setToolbarOpen} />}</div>
    </section>
    const target = parseDocumentLink(props.url)
    return target ? <LinkPreview key={props.url} notes={notes} target={target} t={t} toolbar={props} readOnly={readOnly} open={other => navigate(target, slot, other)} /> : readOnly ? null : <LinkToolbar {...props} />
  }, [notes, t, navigate, previewAttachment, slot, readOnly])
  return <>
    {mounted && !readOnly && <SuggestionMenuController triggerCharacter="[[" getItems={items} floatingUIOptions={documentSuggestionOptions} shouldOpen={state => state.selection.$from.parent.type.name !== 'codeBlock'} />}
    {mounted && <LinkToolbarController linkToolbar={toolbar} />}
    {error && <p role="alert" className={css.error}>{t(error as MessageKey, {} as never)}</p>}
  </>
}

export function DocumentBacklinksPanel({ notes, t, close, navigate, id, sourceVersion }: { notes: DocumentSession; t: Translate; close(): void; navigate: NavigateDocumentLink; id: string; sourceVersion?: string }) {
  const state = useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  const [result, setResult] = useState<DocumentBacklinks>(), [error, setError] = useState(''), [busy, setBusy] = useState(false), [offset, setOffset] = useState(0), [attempt, refresh] = useState(0)
  // Requery after completed saves, not every caret movement or unsaved keystroke.
  const versions = useMemo(() => Object.entries(state.documents).map(([id, note]) => id + ':' + note.current.version).sort().join('|'), [state.documents])
  useEffect(() => {
    if (!id) { setResult(undefined); setBusy(false); return }
    let live = true; setBusy(true); setError('')
    const timer = setTimeout(() => {
      void notes.backlinks(id, offset).then(value => { if (live) setResult(value) }).catch(error => { if (live) setError(error instanceof Error ? error.message : String(error)) }).finally(() => { if (live) setBusy(false) })
    }, 180)
    return () => { live = false; clearTimeout(timer) }
  }, [notes, id, offset, attempt, versions, sourceVersion])
  const open = async (target: LibraryNavigationTarget) => {
    try { await navigate(target, state.paneSlots[state.activePane]!); close() }
    catch (error) { setError(error instanceof Error ? error.message : String(error)) }
  }
  return <aside className={css.settings} aria-label={t('Backlinks')} aria-busy={busy}>
    <header><strong>{t('Backlinks')}</strong><button aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <p className={css.help}>{t('Saved passages that link to this document.')}</p>
    <button disabled={busy} onClick={() => refresh(value => value + 1)}>{t('Refresh')}</button>
    <p role="status" className={css.help}>{busy ? t('Searching…') : t('{count} linked passages', { count: result?.total ?? 0 })}</p>
    <nav className={css.backlinkList} aria-label={t('Linked passages')}>{result?.references.map((link, index) => <button key={link.source.id + ':' + link.sourceBlockId + ':' + index}
      onClick={() => void open({ documentId: link.source.id, ...(link.sourceOffset !== undefined && link.sourceText ? { passage: { offset: link.sourceOffset, text: link.sourceText } } : { blockId: link.sourceBlockId }) })}><strong>{link.source.title || t('Untitled')}</strong><span>{link.excerpt}</span><small>{link.source.path}</small></button>)}</nav>
    {!busy && !result?.total && !error && <p className={css.help}>{t('Type [[ in another document to link here.')}</p>}
    {offset > 0 && <button disabled={busy} onClick={() => setOffset(value => Math.max(0, value - 50))}>{t('Previous results')}</button>}
    {result && offset + result.references.length < result.total && <button disabled={busy} onClick={() => setOffset(value => value + 50)}>{t('Next results')}</button>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {result?.errors.map(row => <p role="alert" key={row.path}>{row.path}: {row.message}</p>)}
  </aside>
}
