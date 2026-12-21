import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { DocumentSession } from './documents.js'
import type { DocumentRead } from '../shared/document-edits.js'
import type { BlockTransferPreview, BlockTransferStatus } from '../shared/document-block-transfer.js'
import type { NoteSummary } from '../shared/document.js'
import type { SavedDocument } from '../shared/document-discovery.js'
import { selectedRoots } from '../shared/block-operations.js'
import { NativeReusablePreview } from './reusable-preview.js'
import type { EditorController } from './controller.js'
import type { MarkdownTransferTarget } from './content-transfer-target.js'
import { prepareContentTransfer, type PreparedContentTransfer } from './content-transfer-preparation.js'
import { openLibraryDocument } from './library-navigation.js'
import { markdownFile } from '../shared/markdown-library.js'
import { FileError } from './file-error.js'
import { externalTransferOrigin } from './content-transfer-origin.js'
import { TransferPositionPicker, transferPositionRequest, type TransferPosition } from './transfer-position-picker.js'
import { TransferDestinationPreview } from './transfer-destination-preview.js'
import css from './document-block-transfer.module.css'

const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
const stateLabel = (state: BlockTransferStatus['state']) => ({ pending: 'Transfer needs attention', complete: 'Transfer complete', undoing: 'Undo needs attention', undone: 'Transfer undone' } as const)[state]

export function BlockTransferDialog({ notes, editor, source, ids = [], kind, initialDestination, initialPosition = { mode: 'end' }, initialVersion, checkAvailable, t, language, theme, close }: {
  notes: DocumentSession; editor: EditorController; source: DocumentRead | MarkdownTransferTarget; ids?: string[]; kind: 'copy' | 'move'; initialDestination?: NoteSummary; initialPosition?: TransferPosition; initialVersion?: string; checkAvailable?(): void; t: Translate; language: string; theme: 'dark' | 'light'; close(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null), search = useRef<HTMLInputElement>(null), live = useRef(true), generation = useRef(0)
  const preparation = useRef<AbortController | undefined>(undefined), converted = useRef<PreparedContentTransfer | undefined>(undefined)
  const [query, setQuery] = useState(''), [matches, setMatches] = useState<NoteSummary[]>([]), [offset, setOffset] = useState(0), [total, setTotal] = useState(0)
  const [destination, setDestination] = useState<NoteSummary | undefined>(initialDestination), [position, setPosition] = useState<TransferPosition>(initialPosition)
  const [choosing, setChoosing] = useState(!initialDestination)
  const [savedDestination, setSavedDestination] = useState<SavedDocument>()
  const [preview, setPreview] = useState<BlockTransferPreview>(), [result, setResult] = useState<BlockTransferStatus>()
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(false), [error, setError] = useState('')
  const failure = useRef<HTMLDivElement>(null)
  useEffect(() => { if (error) failure.current?.scrollIntoView({ block: 'nearest' }) }, [error])
  const native = 'document' in source
  const retire = async () => { preparation.current?.abort(); preparation.current = undefined; const previous = converted.current; converted.current = undefined; await previous?.release() }
  useEffect(() => {
    live.current = true; dialog.current?.showModal()
    const focus = requestAnimationFrame(() => { if (live.current && dialog.current?.open) search.current?.focus() })
    const stop = () => { live.current = false; generation.current++; void retire() }
    const unregister = notes.retainTransferPreparation(stop)
    return () => { cancelAnimationFrame(focus); unregister(); stop(); externalTransferOrigin(source)?.release() }
  }, [])
  useEffect(() => {
    if (!choosing) return
    let active = true
    const timer = setTimeout(() => { setLoading(true); void notes.searchLibrary({ text: query, match: 'title', offset, limit: 20 }).then(value => {
      if (active) { setMatches(value.notes.filter(note => note.path !== source.path)); setTotal(value.total); if (value.errors.length) setError(value.errors.map(row => row.path + ': ' + row.message).join('\n')) }
    }).catch(error => { if (active) setError(detail(error)) }).finally(() => { if (active) setLoading(false) }) }, 120)
    return () => { active = false; clearTimeout(timer) }
  }, [notes, source.path, query, offset, choosing])
  const checkSource = () => {
    checkAvailable?.()
    if (externalTransferOrigin(source)) externalTransferOrigin(source)!.check()
    else if (!native) source.check()
    else {
      const current = notes.readDocument(source.documentId)
      if (source.instanceId !== current.instanceId || source.epoch !== current.epoch || source.revision !== current.revision || current.path !== source.path || current.dirty || current.conflict)
        throw new Error('The document changed. Preview the transfer again.')
    }
  }
  const prepare = async (target: NoteSummary, position: TransferPosition, captured?: SavedDocument) => {
    const ticket = ++generation.current; setDestination(target); setPreview(undefined); setError(''); setBusy(true)
    if (!captured) setSavedDestination(undefined)
    await retire()
    const controller = new AbortController(); preparation.current = controller
    const check = () => {
      controller.signal.throwIfAborted()
      if (!live.current || ticket !== generation.current) throw new Error('The document changed. Preview the transfer again.')
      checkSource()
    }
    let conversion: PreparedContentTransfer | undefined
    try {
      await notes.flushAll(); check()
      const destination = captured ?? await notes.readSavedDocument(target.path); check()
      if (target.path === initialDestination?.path && initialVersion && destination.version !== initialVersion) throw new Error('The document changed. Preview the transfer again.')
      if (destination.kind === 'document' && destination.document.id !== target.id) throw new Error('The document changed. Preview the transfer again.')
      setSavedDestination(destination)
      const insertion = transferPositionRequest(destination, position)
      if (!insertion) return
      conversion = await prepareContentTransfer(notes, source, ids, kind, destination, insertion, check, controller.signal)
      check(); converted.current = conversion; setPreview(conversion.preview); conversion = undefined
    } catch (error) { if (live.current && ticket === generation.current) setError(detail(error)) }
    finally { await conversion?.release(); if (live.current && ticket === generation.current) setBusy(false) }
  }
  const apply = async (value: BlockTransferPreview | BlockTransferStatus, action: 'apply' | 'undo' | 'redo' | 'resume') => {
    setBusy(true); setError('')
    try {
      if (action === 'apply') { checkSource(); await converted.current?.validate(); checkSource() }
      const next = await notes.applyBlockTransfer(value, action)
      await retire()
      if (live.current) { setResult(next); setError(next.error ?? '') }
    } catch (error) { if (live.current) setError(detail(error)) }
    finally { if (live.current) setBusy(false) }
  }
  useEffect(() => { if (initialDestination) void prepare(initialDestination, initialPosition) }, [])
  useEffect(() => { if (choosing) search.current?.focus() }, [choosing])
  const selected = native ? selectedRoots(source.document.blocks, new Set(ids)) : []
  const options = { notes, t, language, theme, preview: () => {} }
  return <dialog ref={dialog} className={css.dialog} aria-label={t(kind === 'copy' ? 'Copy blocks to document' : 'Move blocks to document')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t(kind === 'copy' ? 'Copy blocks to document' : 'Move blocks to document')}</strong><button disabled={busy} aria-label={t('Close block transfer')} onClick={close}>×</button></header>
    <div className={css.body}>
      {result ? <>
        <p role="status">{t(result.files.length ? stateLabel(result.state) : 'Content is already at this position.')}</p><p className={css.path}>{result.destination}</p>
        {(result.state === 'pending' || result.state === 'undoing') && <p>{t('Your content and the original files are retained. Continue when the document errors are resolved.')}</p>}
      </> : <>
        <p>{native ? t(selected.length === 1 ? '{count} block from {title}' : '{count} blocks from {title}', { count: selected.length, title: source.document.title || t('Untitled') }) : t('Transfer complete blocks from {path}', { path: source.path })}</p>
        {!native && source.expanded && <p>{t('The selection expands to complete Markdown blocks. Review the included content before transferring.')}</p>}
        <details><summary>{t('Preview selected content')}</summary>{native ? <NativeReusablePreview {...options} record={{ path: source.path, version: source.version, document: { ...source.document, blocks: selected } }} /> : <pre className={css.source}>{source.text.slice(source.range.from, source.range.to)}</pre>}</details>
        {!choosing && destination ? <section className={css.destination} aria-label={t('Destination document')}><div><strong>{destination.title || t('Untitled')}</strong><small>{t(markdownFile(destination.path) ? 'Markdown' : 'Rich document')} · {destination.path}</small></div><button disabled={busy} onClick={() => setChoosing(true)}>{t('Change destination')}</button></section> : <>
        <label className={css.search}>{t('Destination document')}<input ref={search} type="search" value={query} disabled={busy} placeholder={t('Search documents')} onChange={event => { generation.current++; void retire(); setQuery(event.target.value); setOffset(0); setDestination(undefined); setSavedDestination(undefined); setPosition({ mode: position.mode === 'inside' ? 'end' : position.mode }); setPreview(undefined) }} /></label>
        <nav className={css.results} aria-label={t('Destination documents')} aria-busy={loading}>
          {matches.map(note => <button key={note.id} disabled={busy} aria-current={destination?.id === note.id ? 'true' : undefined} onClick={() => { const next = { mode: position.mode === 'inside' ? 'end' as const : position.mode }; setPosition(next); void prepare(note, next) }}><strong>{note.title || t('Untitled')}</strong><small>{t(markdownFile(note.path) ? 'Markdown' : 'Rich document')} · {note.path}</small></button>)}
          {!matches.length && !loading && <p>{t('No other documents found.')}</p>}
        </nav>
        <div className={css.pagination}>{offset > 0 && <button disabled={busy || loading} onClick={() => setOffset(value => Math.max(0, value - 20))}>{t('Previous results')}</button>}{offset + 20 < total && <button disabled={busy || loading} onClick={() => setOffset(value => value + 20)}>{t('Next results')}</button>}</div>
        </>}
        <TransferPositionPicker record={savedDestination} value={position} busy={busy} t={t} change={next => { setPosition(next); if (destination) void prepare(destination, next, savedDestination) }} />
        {preview && <>
          {preview.files.length ? <TransferDestinationPreview key={preview.key} {...options} editor={editor} value={preview} /> : <p role="status">{t('Content is already at this position.')}</p>}
          {!!preview.warnings?.length && <details open><summary>{t('Conversion details')}</summary><ul>{preview.warnings.map(warning => <li key={warning}>{t(warning as MessageKey, {} as never)}</li>)}</ul></details>}
          {!!preview.files.length && <details><summary>{t(preview.files.length === 1 ? '{count} file will change' : '{count} files will change', { count: preview.files.length })}</summary><ul>{preview.files.map(file => <li key={file.path} className={css.path}>{file.path}{file.links > 0 && <small>{t(file.links === 1 ? '{count} link updated' : '{count} links updated', { count: file.links })}</small>}</li>)}</ul></details>}
        </>}
        {kind === 'move' && !!preview?.files.length && <p className={css.help}>{t('Links follow transferred passages. Original files remain available in transfer history.')}</p>}
      </>}
      {error && <div ref={failure} className={css.error} role="alert"><FileError detail={error} t={t} /></div>}
    </div>
    <footer>{result ? <>
      {result.state === 'complete' && !!result.files.length && <button disabled={busy} onClick={() => void apply(result, 'undo')}>{t('Undo transfer')}</button>}
      {result.state === 'undone' && <button disabled={busy} onClick={() => void apply(result, 'redo')}>{t('Redo transfer')}</button>}
      {(result.state === 'pending' || result.state === 'undoing') && <button disabled={busy} onClick={() => void apply(result, 'resume')}>{t('Continue transfer')}</button>}
      {result.state === 'complete' && <button disabled={busy} onClick={() => { setBusy(true); void openLibraryDocument(notes, editor, result.destination).then(mode => { notes.selectSurface(mode); close() }).catch(error => { if (live.current) { setError(detail(error)); setBusy(false) } }) }}>{t('Open destination')}</button>}
      <button disabled={busy} onClick={close}>{t('Done')}</button>
    </> : <><button disabled={busy} onClick={close}>{t(preview && !preview.files.length ? 'Done' : 'Cancel')}</button>{(!preview || !!preview.files.length) && <button disabled={busy || !preview} onClick={() => preview && void apply(preview, 'apply')}>{t(busy ? 'Working…' : kind === 'copy' ? 'Copy blocks' : 'Move blocks')}</button>}</>}</footer>
  </dialog>
}

export function BlockTransferHistory({ notes, t, close }: { notes: DocumentSession; t: Translate; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null), live = useRef(true)
  const [entries, setEntries] = useState<BlockTransferStatus[]>([]), [selected, setSelected] = useState(''), [offset, setOffset] = useState(0)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const refresh = async () => { const result = await notes.blockTransferHistory(); if (live.current) { setEntries(result.entries); if (result.errors.length) setError(result.errors.map(row => row.path + ': ' + row.message).join('\n')) } }
  const run = async (operation: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await operation(); await refresh() } catch (error) { if (live.current) setError(detail(error)) }
    finally { if (live.current) setBusy(false) }
  }
  useEffect(() => { live.current = true; dialog.current?.showModal(); void run(async () => {}); return () => { live.current = false } }, [])
  const entry = entries.find(entry => entry.key === selected)
  const apply = async (entry: BlockTransferStatus, action: 'undo' | 'redo' | 'resume') => { const result = await notes.applyBlockTransfer(entry, action); if (result.error) throw new Error(result.error) }
  return <dialog ref={dialog} className={css.dialog} aria-label={t('Block transfers')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Block transfers')}</strong><button disabled={busy} aria-label={t('Close block transfer')} onClick={close}>×</button></header>
    <div className={css.body}><nav className={css.results} aria-label={t('Recent block transfers')}>
      {entries.slice(offset, offset + 20).map(entry => <button key={entry.key} disabled={busy} aria-current={entry.key === selected ? 'true' : undefined} onClick={() => setSelected(entry.key)}><strong>{t(stateLabel(entry.state))}</strong><small>{entry.source} → {entry.destination}</small></button>)}
      {!entries.length && !busy && <p>{t('No block transfers yet.')}</p>}
    </nav><div className={css.pagination}>{offset > 0 && <button disabled={busy} onClick={() => setOffset(value => Math.max(0, value - 20))}>{t('Previous results')}</button>}{offset + 20 < entries.length && <button disabled={busy} onClick={() => setOffset(value => value + 20)}>{t('Next results')}</button>}</div>
    {entry && <section><p className={css.path}>{entry.source} → {entry.destination}</p>
      <div className={css.actions}>{entry.state === 'complete' && <button disabled={busy} onClick={() => void run(() => apply(entry, 'undo'))}>{t('Undo transfer')}</button>}
        {entry.state === 'undone' && <button disabled={busy} onClick={() => void run(() => apply(entry, 'redo'))}>{t('Redo transfer')}</button>}
        {(entry.state === 'pending' || entry.state === 'undoing') && <button disabled={busy} onClick={() => void run(() => apply(entry, 'resume'))}>{t('Continue transfer')}</button>}</div>
      <details><summary>{t('Original files')}</summary><ul>{entry.files.map(file => <li key={file.path}><button className={css.path} disabled={busy} onClick={() => void run(async () => {
        const original = await notes.blockTransferOriginal(entry.key, file.path), url = URL.createObjectURL(new Blob([original.text], { type: 'text/plain;charset=utf-8' })), anchor = document.createElement('a')
        anchor.href = url; anchor.download = file.path.split('/').at(-1)!; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 10000)
      })}>{file.path}</button></li>)}</ul></details>
      {entry.error && <div className={css.error}><FileError detail={entry.error} t={t} /></div>}
    </section>}
    {error && <div className={css.error} role="alert"><FileError detail={error} t={t} /></div>}</div>
    <footer><button disabled={busy} onClick={() => void run(async () => {})}>{t('Refresh')}</button><button disabled={busy} onClick={close}>{t('Close')}</button></footer>
  </dialog>
}
