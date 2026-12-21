import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import type { MarkdownMovePreview, MarkdownMoveRecovery } from '../shared/markdown-relocation.js'
import css from './editor.module.css'

const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
function download(blob: Blob, path: string) {
  const url = URL.createObjectURL(blob), anchor = document.createElement('a')
  anchor.href = url; anchor.download = path.split('/').at(-1) || 'original.md'; anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
function Changes({ plan, t }: { plan: MarkdownMovePreview; t: Translate }) {
  return <div className={css.moveChanges}>
    <p>{t('Relative links, attachments and incoming document links will be updated. Originals are kept in file move recovery.')}</p>
    <strong>{t('{count} affected files', { count: plan.files.length })}</strong>
    <ul>{plan.files.map(row => <li key={row.path}><span>{row.path}</span><small>{row.links === 1 ? t('1 link update') : t('{count} link updates', { count: row.links })}</small></li>)}</ul>
    {plan.unresolved.length > 0 && <details><summary>{t('{count} unresolved links will stay unchanged', { count: plan.unresolved.length })}</summary><ul>{plan.unresolved.map(href => <li key={href}>{href}</li>)}</ul></details>}
  </div>
}
export function MarkdownMoveDialog({ editor, t, close, recover }: { editor: EditorController; t: Translate; close(): void; recover(): void }) {
  const current = useSyncExternalStore(editor.subscribe, editor.getSnapshot), [initial] = useState(current)
  const dialog = useRef<HTMLDialogElement>(null), [path, setPath] = useState(initial.path), [plan, setPlan] = useState<MarkdownMovePreview>()
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { dialog.current?.showModal() }, [])
  const stale = current.documentId !== initial.documentId || current.revision !== initial.revision || current.path !== initial.path
  const submit = async () => {
    setBusy(true); setError('')
    try {
      if (stale) throw new Error('The file changed. Refresh the move preview.')
      if (!plan) setPlan(await editor.previewMove(path.trim()))
      else {
        const result = await editor.applyMove(plan)
        if (result.complete) close()
        else { close(); recover() }
      }
    } catch (error) { setError(detail(error)); setPlan(undefined) }
    finally { setBusy(false) }
  }
  return <dialog ref={dialog} className={`${css.fileDestination} ${css.moveDialog}`} aria-label={t('Move or rename Markdown')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Move or rename Markdown')}</strong><button disabled={busy} aria-label={t('Close editor panel')} onClick={close}>×</button></header>
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      <label>{t('New file location')}<input autoFocus required aria-label={t('New file location')} value={path} disabled={busy} onChange={event => { setPath(event.target.value); setPlan(undefined); setError('') }} /></label>
      {plan && <Changes plan={plan} t={t} />}
      {(error || stale) && <p role="alert">{t((error || 'The file changed. Refresh the move preview.') as MessageKey, {} as never)}</p>}
      <footer><button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button><button disabled={busy || stale || !path.trim() || path.trim() === initial.path}>{t(busy ? 'Working…' : plan ? 'Move and update links' : 'Preview move')}</button></footer>
    </form>
  </dialog>
}
export function MarkdownMoveRecoveryDialog({ editor, t, close }: { editor: EditorController; t: Translate; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null), [entries, setEntries] = useState<MarkdownMoveRecovery[]>(), [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [selected, select] = useState<string>()
  const refresh = async () => { const result = await editor.moveRecoveries(); setEntries(result.entries); setErrors(result.errors) }
  useEffect(() => { dialog.current?.showModal(); let live = true; void editor.moveRecoveries().then(result => { if (live) { setEntries(result.entries); setErrors(result.errors); select(result.entries.find(entry => entry.state === 'pending')?.key) } }).catch(error => { if (live) setError(detail(error)) }); return () => { live = false } }, [editor])
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(''); try { await work() } catch (error) { setError(detail(error)) } finally { setBusy(false) } }
  const entry = entries?.find(entry => entry.key === selected)
  return <dialog ref={dialog} className={`${css.fileDestination} ${css.moveDialog}`} aria-label={t('File move recovery')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('File move recovery')}</strong><button disabled={busy} aria-label={t('Close editor panel')} onClick={close}>×</button></header>
    <p>{t('Originals remain available after a move. Interrupted moves may have updated some files. Resolve outside edits before continuing, or download the originals to recover manually.')}</p>
    {!entries && !error && <p role="status">{t('Loading…')}</p>}
    {entries?.length === 0 && <p>{t('No file moves to recover.')}</p>}
    <div className={css.moveEntries}>{entries?.map(row => <button key={row.key} disabled={busy} aria-pressed={selected === row.key} onClick={() => select(row.key)}><span>{row.from} → {row.to}</span><small>{t(row.state === 'complete' ? 'Move completed' : 'Move interrupted')}</small></button>)}</div>
    {entry && <section aria-label={t('Preserved originals')}>
      <h4>{t('Preserved originals')}</h4>
      {entry.error && <p role="alert">{t(entry.error as MessageKey, {} as never)}</p>}
      <ul className={css.moveOriginals}>{entry.files.map((row, index) => <li key={row.path}><span>{row.path}</span><button disabled={busy} onClick={() => void run(async () => { const original = await editor.moveOriginal(entry.key, index); download(new Blob([original.text], { type: 'text/plain;charset=utf-8' }), original.path) })}>{t('Download original')}</button></li>)}</ul>
      <p className={css.help}>{t('A captured original may contain outside edits made during the move. It is kept separately from the reviewed original.')}</p>
      <button disabled={busy} onClick={() => void run(async () => {
        const original = await editor.moveOriginal(entry.key, 0)
        if (!original.captured) throw new Error('The source has not been captured. Its current file remains at the original location.')
        download(await editor.capturedMoveFile(entry.key), entry.from)
      })}>{t('Download captured original')}</button>
      {entry.state === 'pending' && <footer><button disabled={busy} onClick={() => void run(async () => { const result = await editor.applyMove(entry, true); await refresh(); if (!result.complete) setError(result.error || 'The file move did not finish. Open file move recovery to continue.') })}>{t('Continue file move')}</button></footer>}
    </section>}
    {errors.map(error => <p role="alert" key={error}>{error}</p>)}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    <footer><button disabled={busy} onClick={() => void run(refresh)}>{t('Refresh')}</button><button disabled={busy} onClick={close}>{t('Close')}</button></footer>
  </dialog>
}
