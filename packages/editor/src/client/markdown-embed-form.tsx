import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import type { MarkdownLinkTarget, MarkdownLinkValue } from './markdown-link-edit.js'
import { MarkdownLinkFields } from './markdown-link-fields.js'
import { MarkdownLinkPicker } from './markdown-link-picker.js'
import css from './editor.module.css'

/** One guided form, with mutations supplied by the captured primary/private owner. */
export function MarkdownEmbedForm({ editor, path, target, t, close, apply: commit }: {
  editor: EditorController; path: string; target: MarkdownLinkTarget; t: Translate;
  close(): void; apply(value: MarkdownLinkValue): void | Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null), address = useRef<HTMLInputElement>(null), live = useRef(false)
  const [value, setValue] = useState<MarkdownLinkValue>({ label: target.label, href: target.href, wiki: target.wiki })
  const [choosing, setChoosing] = useState(!target.existing), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { live.current = true; dialog.current?.showModal(); if (target.existing) address.current?.focus(); return () => { live.current = false } }, [])
  // End the browser's modal focus restoration before the parent restores its
  // captured CodeMirror selection. Removing an open dialog can reset it later.
  const dismiss = () => { dialog.current?.close(); close() }
  const apply = async (remove = false) => {
    if (busy) return
    setBusy(true); setError('')
    try { await commit({ ...value, remove }); if (live.current) dismiss() }
    catch (error) { if (live.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (live.current) setBusy(false) }
  }
  return <dialog ref={dialog} className={`${css.fileDestination} ${css.linkDialog}`} aria-label={t(target.existing ? 'Edit document embed' : 'Embed document')}
    onCancel={event => { event.preventDefault(); if (!busy) dismiss() }}>
    <header><strong>{t(target.existing ? 'Edit document embed' : 'Embed document')}</strong><button type="button" disabled={busy} aria-label={t('Close editor panel')} onClick={dismiss}>×</button></header>
    <form onSubmit={event => { event.preventDefault(); if (!choosing) void apply() }}>
      <MarkdownLinkFields value={value} change={value => { setValue(value); setError('') }} t={t} disabled={busy} address={address} embedded />
      <MarkdownLinkPicker editor={editor} from={path} t={t} open={choosing} setOpen={setChoosing} disabled={busy} focusAddress={() => address.current?.focus()}
        choose={next => { setValue({ href: next.href, label: value.label.trim() ? value.label : next.label, wiki: false }); setError('') }} />
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
      <footer>{target.existing && <button type="button" disabled={busy} onClick={() => void apply(true)}>{t('Remove embed')}</button>}
        <button type="button" disabled={busy} onClick={dismiss}>{t('Cancel')}</button><button type="submit" disabled={busy || choosing || !value.href.trim()}>{t('Apply embed')}</button></footer>
    </form>
  </dialog>
}
