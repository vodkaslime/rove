import { useContext, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { validateDocument, type NoteDocument } from '../shared/document.js'
import { compareDocuments } from '../shared/library.js'
import { libraryFileId, markdownSummary } from '../shared/markdown-library.js'
import { markdownMetadata } from '../shared/markdown-metadata.js'
import { resolveMarkdownTransclusion } from '../shared/markdown-transclusion.js'
import { resourceUrl } from '../shared/markdown-resources.js'
import { attachmentMediaType } from '../shared/media.js'
import { syncEqual, type SyncReviewSide, type SyncResolution } from '../shared/document-sync.js'
import type { EditorController } from './controller.js'
import type { SyncReviewSession } from './document-sync-review.js'
import type { DocumentEditor } from './document-blocks.js'
import { DocumentAppearance, DocumentMedia, DocumentTranslation, EditorPresentation } from './document-context.js'
import { createPreviewEditor, DocumentPreview } from './document-preview.js'
import { PreviewBoundary } from './document-history.js'
import { historyDiffPlugin } from './document-history-diff.js'
import { parseMarkdownReference } from './markdown-parse.js'
import shared from './document.module.css'
import history from './document-history.module.css'
import css from './document-sync-comparison.module.css'

interface Presentation { document: NoteDocument; warnings: string[] }
const detail = (t: Translate, reason: unknown) => t(String(reason instanceof Error ? reason.message : reason) as MessageKey, {} as never)

/** Display conversion reads only the captured document. Linked Markdown notes
 * remain authored references; native embedded blocks use their saved snapshots.
 */
async function presentation(path: string, side?: SyncReviewSide): Promise<Presentation | undefined> {
  if (!side) return
  if (side.entry.kind === 'document') return { document: validateDocument(JSON.parse(side.source!)), warnings: [] }
  const document: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: libraryFileId(path), title: path.split('/').at(-1)!,
    createdAt: '', updatedAt: '', tags: [], properties: {}, blocks: [] }
  if (side.entry.kind === 'asset') {
    const mime = attachmentMediaType(path, ''), type = mime.startsWith('image/') ? 'image' : mime.startsWith('audio/') ? 'audio' : mime.startsWith('video/') ? 'video' : 'file'
    document.blocks = [{ id: 'compared-attachment', type, props: { url: resourceUrl(path), name: document.title, showPreview: true } }]
    return { document, warnings: [] }
  }
  const metadata = markdownMetadata(side.source!), warnings = metadata.warning ? [metadata.warning] : []
  const resolved = await resolveMarkdownTransclusion({ from: path + '.sync-review', href: path }, {
    resolve: async input => { if (input.from !== path + '.sync-review' || input.href !== path) throw new Error('This linked note is not included in the comparison.'); return { documentId: libraryFileId(path), summary: markdownSummary(path, side.source!, metadata) } },
    markdown: async target => { if (target !== path) throw new Error('This linked note is not included in the comparison.'); return { text: side.source!, version: side.entry.hash } },
    native: async () => { throw new Error('This linked note is not included in the comparison.') }, parse: source => parseMarkdownReference(source),
  })
  if (resolved.issues.some(issue => issue.kind === 'limit')) warnings.push('This preview reached its display limit. The complete saved source is available below.')
  if (resolved.issues.some(issue => issue.kind !== 'limit')) warnings.push('Linked notes are shown as references. Their current content is not part of this saved version.')
  return { document: { ...document, title: markdownSummary(path, side.source!, metadata).title, tags: metadata.tags, properties: metadata.properties, blocks: resolved.blocks }, warnings }
}

export function SyncComparison({ opener, session, editor, t, disabled, choose, refresh, close }: {
  opener: RefObject<HTMLButtonElement | null>; session: SyncReviewSession; editor: EditorController; t: Translate; disabled: boolean;
  choose(choice: SyncResolution['choice']): Promise<void>; refresh(): Promise<void>; close(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null), { language, theme } = useContext(EditorPresentation)
  const [loaded, setLoaded] = useState<{ id: string; language: string; value?: { local?: Presentation; remote?: Presentation }; error?: string }>()
  const current = loaded?.id === session.value.id && loaded.language === language ? loaded : undefined
  const prepared = current?.value, error = current?.error
  const [side, setSide] = useState<'before' | 'after'>('before'), [busy, setBusy] = useState(false), [actionError, setActionError] = useState('')
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const run = async (work: () => Promise<void>) => {
    if (busy || disabled) return
    setBusy(true); setActionError('')
    try { await work() } catch (reason) { if (live.current) setActionError(detail(t, reason)) }
    finally { if (live.current) setBusy(false) }
  }
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => { node.close(); if (opener.current?.isConnected) opener.current.focus() }
  }, [])
  useEffect(() => {
    let live = true
    void Promise.all([presentation(session.value.path, session.value.local), presentation(session.value.path, session.value.remote)])
      .then(([local, remote]) => { if (live) setLoaded({ id: session.value.id, language, value: { local, remote } }) }, reason => { if (live) setLoaded({ id: session.value.id, language, error: detail(t, reason) }) })
    return () => { live = false }
  }, [session, language, t])
  const value = session.value
  const resources = [...new Set([...value.local?.resources ?? [], ...value.remote?.resources ?? []].map(row => row.path))]
  return <dialog ref={dialog} className={`${shared.locationDialog} ${history.dialog} ${css.dialog}`} aria-label={t('Compare versions')}
    onCancel={event => { event.preventDefault(); close() }} onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation() }}>
    <header><div><strong>{t('Compare versions')}</strong><p className={history.help}>{value.path}</p></div><div className={css.headerActions}><button disabled={disabled || busy} onClick={() => void run(refresh)}>{t('Refresh comparison')}</button><button aria-label={t('Close document panel')} onClick={close}>×</button></div></header>
    <p className={history.help}>{t('Compare saved content and media from each device. Unsaved changes are not included.')}</p>
    <div className={`${history.preview} ${css.preview}`}>
      {!prepared && !error && <p role="status">{t('Loading document preview…')}</p>}
      {error && <p role="alert">{error}</p>}
      <div className={history.sideSwitch} role="group" aria-label={t('Version comparison')}>
        <button aria-pressed={side === 'before'} onClick={() => setSide('before')}>{t('This device')}</button>
        <button aria-pressed={side === 'after'} onClick={() => setSide('after')}>{t('Other devices')}</button>
      </div>
      {prepared && <PreviewBoundary key={value.id} t={t}><ComparedDocuments session={session} editor={editor} prepared={prepared} side={side} t={t} language={language} theme={theme} /></PreviewBoundary>}
      {!!resources.length && <details className={history.metadata}><summary>{t('Compared attachments')}</summary><table><thead><tr><th>{t('Attachment')}</th><th>{t('This device')}</th><th>{t('Other devices')}</th></tr></thead><tbody>
        {resources.map(path => { const a = value.local?.resources.find(row => row.path === path), b = value.remote?.resources.find(row => row.path === path)
          return <tr key={path} data-resource-changed={!syncEqual(a?.entry, b?.entry)}><th>{path}{!syncEqual(a?.entry, b?.entry) && <small> · {t('Different content')}</small>}</th>{[a, b].map((row, index) => <td key={index}>{row?.entry ? t('Attachment: {count} bytes', { count: row.entry.bytes }) : row?.error ? detail(t, row.error) : '—'}</td>)}</tr>
        })}
      </tbody></table></details>}
      <details className={history.data}><summary>{t('Complete saved source')}</summary>{(['local', 'remote'] as const).map(side => <section key={side} aria-label={t(side === 'local' ? 'This device' : 'Other devices')}><h3>{t(side === 'local' ? 'This device' : 'Other devices')}</h3><pre>{value[side]?.source ?? t(value[side] ? 'Attachment' : 'Deleted')}</pre></section>)}</details>
    </div>
    <footer><div>{actionError && <p role="alert">{actionError}</p>}<p className={history.help}>{value.local && value.remote && t('Keep both leaves this file unchanged and saves the other version as a separate copy.')}</p></div>
      {value.local && value.remote && <button disabled={disabled || busy || !prepared && !error} onClick={() => void run(() => choose('both'))}>{t('Keep both versions')}</button>}
      <button disabled={disabled || busy || !prepared && !error} onClick={() => void run(() => choose('local'))}>{t(value.local ? 'Keep this device' : 'Keep deletion')}</button>
      <button disabled={disabled || busy || !prepared && !error} onClick={() => void run(() => choose('remote'))}>{t(value.remote ? 'Use other version' : 'Accept deletion')}</button>
    </footer>
  </dialog>
}

function ComparedDocuments({ session, editor, prepared, side, t, language, theme }: {
  session: SyncReviewSession; editor: EditorController; prepared: { local?: Presentation; remote?: Presentation };
  side: 'before' | 'after'; t: Translate; language: string; theme: 'dark' | 'light';
}) {
  const area = useRef<HTMLDivElement>(null), [changeIndex, setChangeIndex] = useState(0)
  const difference = useMemo(() => session.value.local?.entry.kind === 'document' && session.value.remote?.entry.kind === 'document' && prepared.local && prepared.remote
    ? compareDocuments(prepared.local.document, prepared.remote.document) : undefined, [session, prepared])
  const editors = useMemo(() => {
    let local: DocumentEditor | undefined, remote: DocumentEditor | undefined
    try {
      if (prepared.local) local = createPreviewEditor(prepared.local.document, editor.documents, language, difference ? [historyDiffPlugin(() => remote?.prosemirrorState.doc, difference, 'before')] : [], session.local)
      if (prepared.remote) remote = createPreviewEditor(prepared.remote.document, editor.documents, language, difference ? [historyDiffPlugin(() => local?.prosemirrorState.doc, difference, 'after')] : [], session.remote)
      return { local, remote }
    } catch (error) { local?.unmount(); remote?.unmount(); throw error }
  }, [prepared, editor, session, language, difference])
  useEffect(() => () => { editors.local?.unmount(); editors.remote?.unmount() }, [editors])
  const change = difference?.blocks[changeIndex], count = difference?.blocks.length ?? 0
  useEffect(() => {
    if (!change) return
    const frame = requestAnimationFrame(() => { for (const panel of area.current?.querySelectorAll<HTMLElement>('[data-version]') ?? []) panel.querySelector(`[data-id="${CSS.escape(change.id)}"]`)?.scrollIntoView({ block: 'center', inline: 'nearest' }) })
    return () => cancelAnimationFrame(frame)
  }, [change, editors, side])
  return <DocumentTranslation.Provider value={t}><DocumentAppearance.Provider value={{ theme, editable: false }}>
    {count > 0 && <div className={history.changes}>
      <button aria-label={t('Previous change')} onClick={() => setChangeIndex((changeIndex + count - 1) % count)}>↑</button>
      <select aria-label={t('Changed blocks')} value={changeIndex} onChange={event => setChangeIndex(Number(event.target.value))}>{difference!.blocks.map((row, index) => <option key={row.id} value={index}>{index + 1}/{count} · {t(row.kind === 'added' ? 'Added block' : row.kind === 'removed' ? 'Removed block' : row.kind === 'moved' ? 'Moved block' : 'Changed block')}</option>)}</select>
      <button aria-label={t('Next change')} onClick={() => setChangeIndex((changeIndex + 1) % count)}>↓</button>
    </div>}
    <div ref={area} className={`${shared.reviewColumns} ${history.columns} ${css.columns}`} data-visible-side={side}>
      {(['local', 'remote'] as const).map(key => <section key={key} data-version={key === 'local' ? 'before' : 'after'} aria-label={t(key === 'local' ? 'This device' : 'Other devices')}>
        <h3>{t(key === 'local' ? 'This device' : 'Other devices')}</h3>
        {prepared[key]?.warnings.map(warning => <p key={warning} className={history.help}>{detail(t, warning)}</p>)}
        <DocumentMedia.Provider value={{ notes: session[key] }}>{prepared[key] ? <DocumentPreview document={prepared[key]!.document} editor={editors[key]} notes={editor.documents} resources={session[key]} includeTitle={session.value[key]?.entry.kind !== 'markdown'} t={t} language={language} theme={theme} /> : <p>{t('Deleted')}</p>}</DocumentMedia.Provider>
      </section>)}
    </div>
  </DocumentAppearance.Provider></DocumentTranslation.Provider>
}
