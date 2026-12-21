import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { LibraryResult } from '../shared/library.js'
import type { ReuseKind } from '../shared/document-reuse.js'
import type { MarkdownReusable } from '../shared/markdown-reuse.js'
import type { EditorController, EditorSnapshot } from './controller.js'
import css from './document.module.css'

type Props = { editor: EditorController; kind: ReuseKind; t: Translate; close(): void }
const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
export function SaveMarkdownReusable({ editor, kind, t, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), expected = useRef(editor.getSnapshot()), live = useRef(true)
  const [title, setTitle] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { live.current = true; dialog.current?.showModal(); return () => { live.current = false } }, [])
  const save = async () => {
    setBusy(true); setError('')
    try { await editor.saveReusable(kind, title.trim(), expected.current); if (live.current) close() }
    catch (error) { if (live.current) setError(detail(error)) }
    finally { if (live.current) setBusy(false) }
  }
  return <dialog ref={dialog} className={css.reuseDialog} aria-label={t(kind === 'template' ? 'Save as template' : 'Save as fragment')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t(kind === 'template' ? 'Save as template' : 'Save as fragment')}</strong><button disabled={busy} aria-label={t('Close reusable content')} onClick={close}>×</button></header>
    <p>{t(kind === 'template' ? 'Save this Markdown as a reusable starting point. The original file stays in place.' : 'Save the selected Markdown, or the whole body when nothing is selected. Local links and reference definitions travel with it.')}</p>
    <form onSubmit={event => { event.preventDefault(); void save() }}>
      <label>{t('Reusable content name')}<input required autoFocus maxLength={500} value={title} disabled={busy} onChange={event => setTitle(event.target.value)} /></label>
      <footer><button disabled={busy || !title.trim()}>{t(busy ? 'Saving…' : kind === 'template' ? 'Save template' : 'Save fragment')}</button></footer>
    </form>
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </dialog>
}

export function MarkdownReusablePicker({ editor, kind, t, close, preview, sourceTarget }: Props & { sourceTarget?: EditorSnapshot; preview?(record: MarkdownReusable): ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null), expected = useRef(sourceTarget ?? editor.getSnapshot()), live = useRef(true), ticket = useRef(0)
  const [query, setQuery] = useState(''), [offset, setOffset] = useState(0), [result, setResult] = useState<LibraryResult>(), [record, setRecord] = useState<MarkdownReusable>()
  const [title, setTitle] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(false), [error, setError] = useState('')
  useEffect(() => { live.current = true; dialog.current?.showModal(); return () => { live.current = false; ticket.current++ } }, [])
  useEffect(() => {
    let active = true; setLoading(true)
    const timer = setTimeout(() => { void editor.searchReusable(kind, query, offset).then(result => { if (active) setResult(result) }).catch(error => { if (active) setError(detail(error)) }).finally(() => { if (active) setLoading(false) }) }, 120)
    return () => { active = false; clearTimeout(timer) }
  }, [editor, kind, query, offset])
  const select = async (path: string) => {
    const current = ++ticket.current; setRecord(undefined); setError('')
    try { const source = await editor.reusableFile(path); if (live.current && current === ticket.current) { setRecord(source); setTitle(source.title) } }
    catch (error) { if (live.current && current === ticket.current) setError(detail(error)) }
  }
  const run = async (edit = false) => {
    if (!record) return
    setBusy(true); setError('')
    try {
      if (edit) { await editor.open(record.path); if (editor.getSnapshot().path !== record.path) throw new Error(editor.getSnapshot().error) }
      else if (kind === 'template') await editor.newFromTemplate(record, title.trim())
      else await editor.insertReusableFragment(record, expected.current)
      if (live.current) close()
    } catch (error) { if (live.current) setError(detail(error)) }
    finally { if (live.current) setBusy(false) }
  }
  return <dialog ref={dialog} className={css.reusePicker} aria-label={t(kind === 'template' ? 'New from template' : 'Insert fragment')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t(kind === 'template' ? 'New from template' : 'Insert fragment')}</strong><button disabled={busy} aria-label={t('Close reusable content')} onClick={close}>×</button></header>
    <input type="search" autoFocus aria-label={t('Find reusable content')} placeholder={t('Find reusable content')} disabled={busy} value={query} onChange={event => { ticket.current++; setRecord(undefined); setQuery(event.target.value); setOffset(0) }} />
    <div className={css.reuseBody}>
      <nav aria-label={t(kind === 'template' ? 'Templates' : 'Fragments')} aria-busy={loading}>
        {result?.notes.map(note => <button key={note.id} disabled={busy} aria-current={record?.path === note.path ? 'true' : undefined} onClick={() => void select(note.path)}><strong>{note.title}</strong><small>{note.path}</small></button>)}
        {!loading && !result?.notes.length && <p>{t('No reusable Markdown found. Save a Markdown file as a template or fragment.')}</p>}
        {offset > 0 && <button disabled={busy || loading} onClick={() => setOffset(value => Math.max(0, value - 30))}>{t('Previous results')}</button>}
        {!!result && result.total > offset + result.notes.length && <button disabled={busy || loading} onClick={() => setOffset(value => value + 30)}>{t('Next results')}</button>}
      </nav>
      <div className={css.reusePreview}>{record ? <><strong>{record.title}</strong><small>{record.path}</small>{preview ? preview(record) : <pre>{record.text}</pre>}<p>{t('Markdown stays editable. Local links are adjusted for the destination; source files and attachments are kept.')}</p><button disabled={busy} onClick={() => void run(true)}>{t('Edit reusable content')}</button></> : <p>{t('Select an item to preview its content.')}</p>}</div>
    </div>
    {kind === 'template' && record && <label>{t('New file name')}<input aria-label={t('New file name')} maxLength={500} value={title} disabled={busy} onChange={event => setTitle(event.target.value)} /><small>{t('The name sets the file name. Markdown headings and properties stay unchanged.')}</small></label>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {result?.errors.map(row => <p role="alert" key={row.path}>{row.path}: {t(row.message as MessageKey, {} as never)}</p>)}
    <footer><button disabled={busy || !record || kind === 'template' && !title.trim()} onClick={() => void run()}>{t(busy ? 'Working…' : kind === 'template' ? 'Create document' : 'Insert fragment')}</button></footer>
  </dialog>
}
