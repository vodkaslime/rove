import { useEffect, useRef, useState } from 'react'
import type { MessageKey } from '@rove/runtime/i18n'
import type { NoteSummary } from '../shared/document.js'
import type { ReuseKind } from '../shared/document-reuse.js'
import type { LibraryResult } from '../shared/library.js'
import { markdownFile } from '../shared/markdown-library.js'
import type { EditorController, EditorSnapshot } from './controller.js'
import { insertFragment, insertFragmentContent, requireFragmentTarget, type FragmentTarget } from './document-reuse-actions.js'
import { convertReusable, type ReusableConversion, type ReusableSource } from './reusable-conversion.js'
import { NativeReusablePreview, MarkdownReusablePreview, SavedPreview, type ReusablePreviewOptions } from './reusable-preview.js'
import { openLibraryDocument } from './library-navigation.js'
import css from './document.module.css'

type Destination = { format: 'document'; target?: FragmentTarget; folder?: string } | { format: 'markdown' }
export interface MarkdownFragmentDestination { path: string; check(): void; insert(text: string, validate: () => Promise<void>): Promise<void> }
type Props = ReusablePreviewOptions & { editor: EditorController; kind: ReuseKind; destination: Destination; sourceTarget?: EditorSnapshot; fragmentDestination?: MarkdownFragmentDestination; close(): void }
const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
const sourceTitle = (source: ReusableSource) => source.format === 'document' ? source.record.document.title : source.record.title

/** Both editing surfaces discover the same ordinary library. Exact reuse keeps
 * its existing owners; crossing formats requires a prepared destination review. */
export function ReusableContentPicker({ editor, kind, destination, sourceTarget, fragmentDestination, close, ...options }: Props) {
  const { notes, t } = options
  const dialog = useRef<HTMLDialogElement>(null), search = useRef<HTMLInputElement>(null), live = useRef(true), ticket = useRef(0)
  const expected = useRef(sourceTarget ?? editor.getSnapshot()), nativeExpected = useRef(notes.getSnapshot())
  const [query, setQuery] = useState(''), [offset, setOffset] = useState(0), [result, setResult] = useState<LibraryResult>()
  const [source, setSource] = useState<ReusableSource>(), [conversion, setConversion] = useState<ReusableConversion>()
  const [title, setTitle] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(false), [preparing, setPreparing] = useState(false), [error, setError] = useState('')
  useEffect(() => { live.current = true; dialog.current?.showModal(); search.current?.focus(); return () => { live.current = false; ticket.current++ } }, [])
  useEffect(() => {
    let active = true; setLoading(true)
    const timer = setTimeout(() => { void notes.searchLibrary({ text: query, reuse: kind, offset, limit: 30 }).then(value => { if (active) setResult(value) }).catch(error => { if (active) setError(detail(error)) }).finally(() => { if (active) setLoading(false) }) }, 120)
    return () => { active = false; clearTimeout(timer) }
  }, [notes, kind, query, offset])
  const select = async (entry: NoteSummary) => {
    const current = ++ticket.current; setSource(undefined); setConversion(undefined); setError(''); setPreparing(true)
    try {
      const selected: ReusableSource = markdownFile(entry.path) ? { format: 'markdown', record: await editor.reusableFile(entry.path) } : { format: 'document', record: await notes.reusable(entry.id) }
      if (!live.current || current !== ticket.current) return
      setSource(selected); setTitle(sourceTitle(selected))
      const value = selected.format !== destination.format ? await convertReusable(selected, destination.format, kind, notes, editor, destination.format === 'markdown' && kind === 'fragment' ? fragmentDestination?.path ?? expected.current.path : selected.record.path) : undefined
      if (live.current && current === ticket.current) setConversion(value)
    } catch (error) { if (live.current && current === ticket.current) setError(detail(error)) }
    finally { if (live.current && current === ticket.current) setPreparing(false) }
  }
  const requireDestination = () => {
    if (!live.current) throw new Error('The editor has stopped.')
    if (fragmentDestination) { fragmentDestination.check(); return }
    if (destination.format === 'markdown') {
      const next = editor.getSnapshot(), previous = expected.current
      if (next.documentId !== previous.documentId || next.revision !== previous.revision || next.path !== previous.path || next.from !== previous.from || next.to !== previous.to) throw new Error('The insertion document changed. Open the fragment picker again.')
    } else if (destination.target) requireFragmentTarget(notes, destination.target)
    else {
      const next = notes.getSnapshot(), previous = nativeExpected.current
      if (next.current?.document.id !== previous.current?.document.id || next.epoch !== previous.epoch || next.revision !== previous.revision || next.activePane !== previous.activePane || JSON.stringify(next.panes) !== JSON.stringify(previous.panes)) throw new Error('The insertion document changed. Open the fragment picker again.')
    }
  }
  const use = async (edit = false) => {
    if (!source) return
    setBusy(true); setError('')
    try {
      if (edit) { const mode = await openLibraryDocument(notes, editor, source.record.path); notes.selectSurface(mode) }
      else if (source.format === destination.format) {
        if (source.format === 'document' && destination.format === 'document') {
          if (kind === 'template') await notes.useTemplate(source.record.document.id, source.record.version, title.trim(), destination.folder)
          else if (destination.target) await insertFragment(notes, destination.target, source.record)
        } else if (source.format === 'markdown') {
          if (kind === 'template') await editor.newFromTemplate(source.record, title.trim())
          else if (fragmentDestination) {
            requireDestination()
            const text = await editor.prepareReusableFragment(source.record, fragmentDestination.path), record = source.record
            requireDestination(); await fragmentDestination.insert(text, async () => { await editor.reusableFile(record.path, record.version) })
          }
          else await editor.insertReusableFragment(source.record, expected.current)
        }
      } else {
        if (!conversion) return
        requireDestination(); await conversion.validate(); requireDestination()
        if (destination.format === 'document') {
          await notes.withImportedDocument(conversion.document, conversion.attachments, async document => {
            await conversion.validate(); requireDestination()
            if (kind === 'template') await notes.create(title.trim(), destination.folder, document)
            else if (destination.target) insertFragmentContent(notes, destination.target, document)
          })
        } else if (source.format === 'document' && conversion.text !== undefined) {
          if (kind === 'template') await editor.newFromConvertedTemplate(source.record, conversion.text, title.trim())
          else if (fragmentDestination) await fragmentDestination.insert(conversion.text, conversion.validate)
          else await editor.insertConvertedFragment(conversion.text, expected.current, conversion.validate)
        }
      }
      if (live.current) close()
    } catch (error) { if (live.current) setError(detail(error)) }
    finally { if (live.current) setBusy(false) }
  }
  const crossing = source && source.format !== destination.format
  const label = destination.format === 'markdown' ? 'New file name' : 'New document title'
  return <dialog ref={dialog} className={css.reusePicker} aria-label={t(kind === 'template' ? 'New from template' : 'Insert fragment')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t(kind === 'template' ? 'New from template' : 'Insert fragment')}</strong><button disabled={busy} aria-label={t('Close reusable content')} onClick={close}>×</button></header>
    <input ref={search} type="search" aria-label={t('Find reusable content')} placeholder={t('Find reusable content')} value={query} disabled={busy} onChange={event => { ticket.current++; setSource(undefined); setConversion(undefined); setPreparing(false); setError(''); setQuery(event.target.value); setOffset(0) }} />
    <div className={css.reuseBody}>
      <nav aria-label={t(kind === 'template' ? 'Templates' : 'Fragments')} aria-busy={loading}>
        {result?.notes.map(note => <button key={note.id} disabled={busy} aria-current={source?.record.path === note.path ? 'true' : undefined} onClick={() => void select(note)}><strong>{note.title}</strong><small>{t(markdownFile(note.path) ? 'Markdown' : 'Rich document')} · {note.path}</small></button>)}
        {!loading && !result?.notes.length && <p>{t('No reusable content found. Save a document as a template or save blocks as a fragment.')}</p>}
        {offset > 0 && <button disabled={busy || loading} onClick={() => setOffset(value => Math.max(0, value - 30))}>{t('Previous results')}</button>}
        {!!result && result.total > offset + result.notes.length && <button disabled={busy || loading} onClick={() => setOffset(value => value + 30)}>{t('Next results')}</button>}
      </nav>
      <div className={css.reusePreview} aria-busy={preparing}>
        {source ? <><strong>{sourceTitle(source)}</strong><small>{source.record.path}</small>
          {crossing ? <>
            <p>{t(destination.format === 'document' ? 'Preview as rich document' : 'Preview as Markdown')}</p>
            {conversion && <>
              {destination.format === 'document' ? <SavedPreview {...options} blocks={conversion.document.blocks} id={conversion.document.id} /> : <MarkdownReusablePreview {...options} editor={editor} record={{ path: conversion.path, text: conversion.text!, title: sourceTitle(source), version: source.record.version, kind }} />}
            </>}
          </> : source.format === 'document' ? <><NativeReusablePreview {...options} record={source.record} /><p>{t('Formatting, local attachments and stored block data are retained.')}</p></> : <><MarkdownReusablePreview {...options} editor={editor} record={source.record} /><p>{t('Markdown stays editable. Local links are adjusted for the destination; source files and attachments are kept.')}</p></>}
          <button disabled={busy || preparing} onClick={() => void use(true)}>{t('Edit reusable content')}</button>
        </> : !preparing && <p>{t('Select an item to preview its content.')}</p>}
        {preparing && <p role="status">{t('Loading document preview…')}</p>}
      </div>
    </div>
    {conversion && <details className={css.reuseConversion} open><summary>{t('Conversion details')}</summary><ul aria-label={t('Conversion details')}>{conversion.warnings.map(warning => <li key={warning}>{t(warning as MessageKey, {} as never)}</li>)}</ul></details>}
    {kind === 'template' && source && <label>{t(label)}<input aria-label={t(label)} value={title} disabled={busy} maxLength={500} onChange={event => setTitle(event.target.value)} />{destination.format === 'markdown' && <small>{t('The name sets the file name. Markdown headings and properties stay unchanged.')}</small>}</label>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {result?.errors.map(row => <p role="alert" key={row.path}>{row.path}: {t(row.message as MessageKey, {} as never)}</p>)}
    <footer><button disabled={busy || preparing || !source || !!crossing && !conversion || kind === 'template' && !title.trim()} onClick={() => void use()}>{t(busy ? 'Working…' : kind === 'template' ? 'Create document' : 'Insert fragment')}</button></footer>
  </dialog>
}
