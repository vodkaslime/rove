import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { ReuseKind } from '../shared/document-reuse.js'
import type { DocumentSession } from './documents.js'
import css from './document.module.css'

export function SaveReusable({ notes, id, kind, selection, t, close }: { notes: DocumentSession; id: string; kind: ReuseKind; selection?: string[]; t: Translate; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [title, setTitle] = useState(notes.document(id)?.current.document.title ?? ''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className={css.reuseDialog} aria-label={t(kind === 'template' ? 'Save as template' : 'Save as fragment')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t(kind === 'template' ? 'Save as template' : 'Save as fragment')}</strong><button disabled={busy} aria-label={t('Close reusable content')} onClick={close}>×</button></header>
    <p>{t(kind === 'template' ? 'Keep a reusable starting point, including its properties and attachments.' : 'Keep these blocks to insert into another document. Original content stays in place.')}</p>
    <form onSubmit={event => { event.preventDefault(); setBusy(true); setError(''); void notes.saveReusable(id, kind, title.trim(), selection).then(close).catch(error => setError(String(error.message || error))).finally(() => setBusy(false)) }}>
      <label>{t('Reusable content name')}<input autoFocus required maxLength={500} value={title} disabled={busy} onChange={event => setTitle(event.target.value)} /></label>
      <footer><button disabled={busy || !title.trim()}>{t(busy ? 'Saving…' : kind === 'template' ? 'Save template' : 'Save fragment')}</button></footer>
    </form>
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </dialog>
}

