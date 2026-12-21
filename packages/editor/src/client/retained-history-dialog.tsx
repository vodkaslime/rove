import { useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import type { RetainedHistory } from '../shared/history-retention.js'
import type { RetainedVersions, RetainedVersionPreview, RetainedVersionResult } from '../shared/retained-history.js'
import { DocumentPreview } from './document-preview.js'
import { PreviewBoundary } from './document-history.js'
import { MarkdownReusablePreview } from './reusable-preview.js'
import { openLibraryDocument } from './library-navigation.js'
import { DocumentAppearance, DocumentMedia, DocumentTranslation, EditorPresentation } from './document-context.js'
import css from './source-history.module.css'
import own from './retained-history.module.css'

function SavedContent({ value, editor, t }: { value: RetainedVersionPreview; editor: EditorController; t: Translate }) {
  const { language, theme } = useContext(EditorPresentation), notes = editor.documents
  const media = useMemo(() => notes ? { notes } : undefined, [notes])
  const source = useMemo(() => value.kind === 'markdown' ? { path: value.destination, text: value.text, version: value.version } : undefined, [value])
  return <div className={own.content}>
    <PreviewBoundary key={value.version} t={t}>
      {value.kind === 'native' && <DocumentTranslation.Provider value={t}><DocumentAppearance.Provider value={{ theme, editable: false }}><DocumentMedia.Provider value={media}>
        <DocumentPreview document={value.document} notes={notes} t={t} language={language} theme={theme} />
      </DocumentMedia.Provider></DocumentAppearance.Provider></DocumentTranslation.Provider>}
      {source && notes && <MarkdownReusablePreview record={source} editor={editor} notes={notes} t={t} language={language} theme={theme} preview={() => {}} showSource={false} />}
    </PreviewBoundary>
    <details><summary>{t('Saved source')}</summary><pre>{value.originalText}</pre></details>
    {value.kind === 'markdown' && value.text !== value.originalText && <details><summary>{t('Source at recovery location')}</summary><pre>{value.text}</pre></details>}
  </div>
}

export function RetainedHistoryDialog({ history, editor, t, close }: { history: RetainedHistory; editor: EditorController; t: Translate; close(): void }) {
  const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot)
  const dialog = useRef<HTMLDialogElement>(null), mounted = useRef(false), working = useRef(false)
  const [destination, setDestination] = useState(() => {
    const name = (history.title || t('Untitled')).replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 65) || 'Untitled'
    return `${state.settings.value.libraryFolders?.[0] ?? 'Notes'}/${t('Recovered {title}', { title: name })}-${crypto.randomUUID().slice(0, 8)}${history.kind === 'native' ? '.rove.json' : '.md'}`
  })
  const [versions, setVersions] = useState<RetainedVersions>(), [offset, setOffset] = useState(0), [key, setKey] = useState('')
  const [preview, setPreview] = useState<RetainedVersionPreview>(), [saved, setSaved] = useState<RetainedVersionResult>()
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const disabled = busy || !state.active
  const run = async (work: () => Promise<void>) => {
    if (working.current || !editor.getSnapshot().active) return
    working.current = true; setBusy(true); setError('')
    try { await work() } catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : String(reason)) }
    finally { working.current = false; if (mounted.current) setBusy(false) }
  }
  const load = (page: number) => run(async () => {
    const value = await editor.retainedHistoryVersions(history.namespace, page)
    if (mounted.current) { setVersions(value); setOffset(page); setPreview(undefined); setKey(''); setSaved(undefined) }
  })
  useEffect(() => {
    mounted.current = true
    const previous = window.document.activeElement
    dialog.current?.showModal(); void load(0)
    return () => { mounted.current = false; if (previous instanceof HTMLElement && previous.isConnected) previous.focus() }
  }, [editor, history.namespace])
  const select = (next: string) => run(async () => {
    setPreview(undefined); setSaved(undefined); setKey(next)
    const value = await editor.previewRetainedVersion({ namespace: history.namespace, key: next, destination })
    if (mounted.current) setPreview(value)
  })
  const restore = () => run(async () => {
    if (!preview) return
    const result = await editor.restoreRetainedVersion({ namespace: preview.namespace, key: preview.key, destination: preview.destination, version: preview.version })
    if (mounted.current) setSaved(result)
    await editor.documents?.refresh()
  })
  const download = () => {
    if (!preview) return
    const url = URL.createObjectURL(new Blob([preview.originalText], { type: preview.kind === 'native' ? 'application/json' : 'text/markdown;charset=utf-8' })), link = window.document.createElement('a')
    link.href = url; link.download = preview.destination.split('/').at(-1)!; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return createPortal(<dialog ref={dialog} className={`${css.dialog} ${own.dialog}`} aria-label={t('Recover saved history')} aria-busy={busy} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><div><strong>{t('Recover saved history')}</strong><small>{history.title || t('Untitled')}</small></div><button disabled={busy} aria-label={t('Close version history')} onClick={close}>×</button></header>
    <form className={own.destination} onSubmit={event => { event.preventDefault(); if (key) void select(key) }}>
      <label>{t('Recovery file path')}<input required maxLength={2000} spellCheck={false} value={destination} disabled={disabled || !!saved} onChange={event => { setDestination(event.target.value); setPreview(undefined); setError('') }} /></label>
      <button disabled={disabled || !key || !!saved}>{t('Preview version')}</button>
    </form>
    <div className={css.body}>
      <div className={own.versions}>
        <nav aria-label={t('Saved versions')}>
          {versions?.entries.map(row => <button key={row.key} disabled={disabled} aria-current={key === row.key ? 'true' : undefined} onClick={() => void select(row.key)}>
            <time dateTime={row.capturedAt}>{new Date(row.capturedAt).toLocaleString()}</time><span>{row.title || t('Untitled')}</span>
          </button>)}
          {versions?.total === 0 && <p>{t('No retained version history.')}</p>}
        </nav>
        {!!versions && versions.total > 50 && <div className={own.pages}>
          <button disabled={disabled || offset === 0} onClick={() => void load(Math.max(0, offset - 50))}>{t('Previous')}</button>
          <button disabled={disabled || offset + 50 >= versions.total} onClick={() => void load(offset + 50)}>{t('Next')}</button>
        </div>}
      </div>
      <section className={css.preview} aria-label={t('Recovery preview')}>
        {preview ? <SavedContent value={preview} editor={editor} t={t} /> : <p className={css.empty}>{t('Select a saved version to recover.')}</p>}
      </section>
    </div>
    <div className={css.messages}>
      <p>{t('Recover a new local note. Existing notes and saved history stay intact. Relative links are adjusted for the recovery location.')}</p>
      {!!preview?.unresolved.length && <details><summary>{t('{count} unresolved links will stay unchanged', { count: preview.unresolved.length })}</summary>{preview.unresolved.map((link, index) => <p key={index}>{link}</p>)}</details>}
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
      {saved && <p role="status">{t('Recovered to {path}', { path: saved.path })}</p>}
      {busy && <p role="status">{t('Working…')}</p>}
    </div>
    <footer><button disabled={disabled} onClick={() => void load(offset)}>{t('Refresh')}</button>
      <button disabled={disabled || !preview} onClick={download}>{t('Download saved source')}</button>
      {saved ? <button className={css.restore} disabled={disabled} onClick={() => void run(async () => {
        if (editor.documents) await openLibraryDocument(editor.documents, editor, saved.path)
        else if (saved.kind === 'markdown') await editor.open(saved.path)
        else throw new Error('The document editor is unavailable.')
        close()
      })}>{t('Open recovered note')}</button> : <button className={css.restore} disabled={disabled || !preview} onClick={() => void restore()}>{t('Recover as new note')}</button>}
    </footer>
  </dialog>, window.document.body)
}
