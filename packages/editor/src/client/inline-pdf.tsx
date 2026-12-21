import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { PdfDocument } from '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client'
import type { Translate } from '@rove/runtime/i18n'
import type { DocumentFileResources } from './document-context.js'
import { InlinePdfSession, type PdfPresentationBinding } from './inline-pdf-session.js'
import { useDocumentResourceRevision } from './document-resource-hook.js'
import css from './inline-pdf.module.css'

export const PdfPresentationContext = createContext(createSnapshotStore<PdfPresentationBinding | undefined>(undefined))

export function InlinePdf(props: { notes: DocumentFileResources; url: string; name: string; t: Translate; initialPage?: number }) {
  return <PdfView key={props.url + ':' + (props.initialPage ?? 1)} {...props} />
}

function PdfView({ notes, url, name, t, initialPage = 1 }: Parameters<typeof InlinePdf>[0]) {
  const source = useContext(PdfPresentationContext), binding = useSyncExternalStore(source.subscribe, source.getSnapshot)
  const host = useRef<HTMLDivElement>(null), canvasHost = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [loaded, setLoaded] = useState<{ owner: InlinePdfSession; document: PdfDocument }>()
  const [page, setPage] = useState(initialPage), [input, setInput] = useState(String(initialPage))
  const [error, setError] = useState<'password' | 'load'>(), [rendered, setRendered] = useState(false), [ratio, setRatio] = useState(4 / 3)
  const revision = useDocumentResourceRevision(notes, url)
  useEffect(() => {
    const observer = new IntersectionObserver(entries => setVisible(entries.some(entry => entry.isIntersecting)), { rootMargin: '200px' })
    if (host.current) observer.observe(host.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    setLoaded(undefined); setRendered(false); setError(undefined)
    if (!visible || !binding || binding.signal.aborted) return
    let live = true
    const failed = (error: unknown) => { if (live) { setRendered(false); setError(error instanceof Error && error.name === 'PasswordException' ? 'password' : 'load') } }
    const owner = new InlinePdfSession(binding, notes.acquireFileBlob(url, false), failed)
    void owner.document.then(document => {
      if (!live || owner.signal.aborted) return
      setPage(value => Math.min(value, document.numPages)); setLoaded({ owner, document })
    }).catch(failed)
    return () => { live = false; owner.dispose() }
  }, [visible, binding, notes, url, revision])
  useEffect(() => { setInput(String(page)) }, [page])
  useEffect(() => {
    setRendered(false)
    if (!loaded || !binding || loaded.owner.signal.aborted || !canvasHost.current) return
    const lifetime = new AbortController(), signal = AbortSignal.any([lifetime.signal, loaded.owner.signal])
    const canvas = document.createElement('canvas')
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', name + ' · ' + page)
    canvasHost.current.append(canvas)
    const render = binding.presentation.renderPdfPage(loaded.document, page, canvas, signal, window.devicePixelRatio || 1)
    void render.then(size => {
      if (!signal.aborted) { setRatio(size.width / size.height); setRendered(true) }
    }).catch(() => { if (!signal.aborted) setError('load') }).finally(() => { if (signal.aborted) { canvas.width = 0; canvas.height = 0 } })
    return () => { lifetime.abort(); canvas.remove(); const clear = () => { canvas.width = 0; canvas.height = 0 }; void render.then(clear, clear) }
  }, [loaded, binding, page, name])
  const count = loaded && !loaded.owner.signal.aborted ? loaded.document.numPages : 0
  const changePage = (value: number) => { if (count) { const next = Math.max(1, Math.min(count, value)); setPage(next); setInput(String(next)) } }
  const commit = () => { const value = Number(input); if (Number.isSafeInteger(value) && value > 0) changePage(value); else setInput(String(page)) }
  return <div ref={host} className={css.preview} style={{ maxWidth: Math.min(672, ratio * 420) }} data-inline-pdf={url} contentEditable={false} onKeyDown={event => event.stopPropagation()}>
    <div className={css.toolbar}>
      <span>{t('PDF')}</span>
      <button type="button" aria-label={t('Previous PDF page')} disabled={!count || page <= 1} onClick={() => changePage(page - 1)}>‹</button>
      <input type="number" min={1} max={count || undefined} aria-label={t('PDF page')} value={input} disabled={!count} onChange={event => setInput(event.target.value)} onBlur={commit} onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); commit() }
        if (event.key === 'Escape') { event.preventDefault(); setInput(String(page)) }
      }} />
      <span aria-label={t('PDF page count')}>/ {count || '—'}</span>
      <button type="button" aria-label={t('Next PDF page')} disabled={!count || page >= count} onClick={() => changePage(page + 1)}>›</button>
    </div>
    <div className={css.page} style={{ aspectRatio: ratio }}>
      <div ref={canvasHost} className={css.canvas} data-ready={rendered && !error ? 'true' : 'false'} />
      {(!binding || error || !rendered) && <div className={css.status} role="status">
        {!binding ? t('The PDF reader is unavailable.') : error === 'password' ? t('This PDF requires a password. Open it in a reader that supports passwords.') : error ? t('This PDF could not be loaded. Check the file or retry.') : t('Loading PDF preview…')}
        {error && binding && <button type="button" onClick={() => notes.refreshFile(url)}>{t('Retry PDF preview')}</button>}
      </div>}
    </div>
  </div>
}
