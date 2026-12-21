import { useEffect, useRef, useState } from 'react'
import type { Translate, MessageKey } from '@rove/runtime/i18n'
import type { DocumentSession } from './documents.js'
import { webAddress } from '../shared/document-web.js'
import css from './editor.module.css'

/** Download only after an explicit gesture. Unmount and Cancel discard late results. */
export function WebImageInput({ notes, t, select, changed, disabled = false, initialHref = '' }: { notes: DocumentSession; t: Translate; select(file: File): void | Promise<void>; changed?(): void; disabled?: boolean; initialHref?: string }) {
  const [href, setHref] = useState(initialHref), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const pending = useRef<ReturnType<DocumentSession['fetchWebImage']>>(undefined), live = useRef(false)
  useEffect(() => { live.current = true; return () => { live.current = false; pending.current?.cancel(); pending.current = undefined } }, [])
  const cancel = () => { pending.current?.cancel(); pending.current = undefined; setBusy(false) }
  const download = async () => {
    if (busy || disabled || pending.current) return
    setError(''); setBusy(true)
    let request: ReturnType<DocumentSession['fetchWebImage']> | undefined, applying = false
    try {
      request = notes.fetchWebImage(webAddress(href)); pending.current = request
      const file = await request.result
      if (live.current && pending.current === request) { pending.current = undefined; setBusy(false); applying = true; await select(file) }
    } catch (failure) {
      if (live.current && (applying || !request || pending.current === request)) {
        const message = failure instanceof Error ? failure.message : ''
        // Transport diagnostics may contain the submitted URL. Keep credential-bearing
        // query strings out of the presentation and use stable localized copy.
        const known = ['Enter a complete HTTP or HTTPS link.', 'The image redirect could not be followed. Use its final URL.', 'The address did not return a complete image.', 'Use a direct PNG, JPEG, WebP or GIF image URL.', 'Choose a web image up to 8 MiB and within the configured image limit.', 'The downloaded image is damaged or exceeds the configured image limits.']
        setError(known.includes(message) ? message : 'The image could not be downloaded or inserted. Check the URL and try again.')
      }
    } finally { if (live.current && (!request || pending.current === request)) { pending.current = undefined; setBusy(false) } }
  }
  return <div className={css.webImageInput}>
    <label>{t('Image URL')}<input type="text" inputMode="url" value={href} disabled={busy || disabled} placeholder={t('Image URL')} maxLength={4096}
      onChange={event => { setHref(event.target.value); setError(''); changed?.() }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); void download() } }} /></label>
    <p className={css.help}>{t('Import a PNG, JPEG, WebP or GIF up to 8 MiB. It will be stored locally when applied.')}</p>
    <div className={css.imageSource}><button type="button" disabled={busy || disabled || !href.trim()} onClick={() => void download()}>{t(busy ? 'Downloading image…' : 'Download image')}</button>
      {busy && <button type="button" onClick={cancel}>{t('Cancel download')}</button>}</div>
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </div>
}

export function WebImageDialog({ notes, t, close, apply }: { notes: DocumentSession; t: Translate; close(): void; apply(file: File): void | Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null), live = useRef(false)
  const [file, setFile] = useState<File>(), [preview, setPreview] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { live.current = true; dialog.current?.showModal(); return () => { live.current = false } }, [])
  useEffect(() => { if (!file) { setPreview(''); return }; const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url) }, [file])
  return <dialog ref={dialog} className={`${css.fileDestination} ${css.linkDialog} ${css.imageDetails}`} aria-label={t('Insert image from URL')}
    onCancel={event => { event.preventDefault(); if (!busy) close() }}>
    <header><strong>{t('Insert image from URL')}</strong><button type="button" disabled={busy} aria-label={t('Close image panel')} onClick={close}>×</button></header>
    <WebImageInput notes={notes} t={t} disabled={busy} changed={() => { setFile(undefined); setError('') }} select={file => { setFile(file); setError('') }} />
    {preview && <img className={css.imagePreview} src={preview} alt={file?.name ?? ''} />}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    <footer><button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button><button type="button" disabled={busy || !file} onClick={async () => {
      if (!file || busy) return
      setBusy(true); setError('')
      try { await apply(file); if (live.current) close() }
      catch (failure) { if (live.current) setError(failure instanceof Error ? failure.message : String(failure)) }
      finally { if (live.current) setBusy(false) }
    }}>{t('Insert image')}</button></footer>
  </dialog>
}
