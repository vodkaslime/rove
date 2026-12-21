import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController, MarkdownLinkCapture } from './controller.js'
import { MarkdownLinkFields } from './markdown-link-fields.js'
import { MarkdownLinkPicker } from './markdown-link-picker.js'
import css from './editor.module.css'

export function MarkdownLinkDialog({ editor, capture, t, close }: { editor: EditorController; capture: MarkdownLinkCapture; t: Translate; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null), address = useRef<HTMLInputElement>(null)
  const [label, setLabel] = useState(capture.initialLabel ?? capture.target.label), [href, setHref] = useState(capture.target.href), [wiki, setWiki] = useState(capture.target.wiki)
  const [choosing, setChoosing] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { dialog.current?.showModal(); address.current?.focus(); address.current?.select() }, [])
  const apply = async (remove = false) => {
    if (busy) return
    setBusy(true); setError('')
    try { await editor.applyMarkdownLink(capture, { label, href, wiki, remove }); close() }
    catch (error) { setError(error instanceof Error ? error.message : String(error)) }
    finally { setBusy(false) }
  }
  return <dialog ref={dialog} className={`${css.fileDestination} ${css.linkDialog}`} aria-label={t(capture.target.existing ? 'Edit link' : 'Insert link')}
    onCancel={event => { event.preventDefault(); if (!busy) close() }}>
    <header><strong>{t(capture.target.existing ? 'Edit link' : 'Insert link')}</strong><button type="button" disabled={busy} aria-label={t('Close editor panel')} onClick={close}>×</button></header>
    <form onSubmit={event => { event.preventDefault(); if (!choosing) void apply() }}>
      <MarkdownLinkFields value={{ label, href, wiki }} change={value => { setLabel(value.label); setHref(value.href); setWiki(value.wiki === true); setError('') }} t={t} disabled={busy} address={address} />
      <MarkdownLinkPicker editor={editor} from={capture.selection.path} t={t} open={choosing} setOpen={setChoosing} disabled={busy}
        focusAddress={() => address.current?.focus()} choose={value => { setHref(value.href); setWiki(false); if (!label.trim()) setLabel(value.label); setError('') }} />
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
      <footer>
        {capture.target.existing && <button className={css.unlink} type="button" disabled={busy} onClick={() => void apply(true)}>{t('Remove link')}</button>}
        <button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button>
        <button disabled={busy || choosing || !href.trim()}>{t(busy ? 'Working…' : 'Apply link')}</button>
      </footer>
    </form>
  </dialog>
}
