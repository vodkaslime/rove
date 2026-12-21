import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { DocumentSession } from './documents.js'
import type { EditorController } from './controller.js'
import { EditorExtensionRun, type ExtensionTarget } from './editor-extension-run.js'
import type { EditorExtensionKind, RegisteredEditorExtension } from './editor-extensions.js'
import { downloadExtensionFile } from './editor-extension-target.js'
import { DocumentAppearance, DocumentMedia, DocumentTranslation } from './document-context.js'
import { DocumentPreview } from './document-preview.js'
import css from './document.module.css'
import styles from './editor-extension.module.css'

export type ExtensionTargets = Partial<Record<EditorExtensionKind, ExtensionTarget>>
export function EditorExtensionDialog({ notes, source, targets, initial, t, language, theme, previewAttachment, close }: {
  notes: DocumentSession; source?: EditorController; targets: ExtensionTargets; initial?: RegisteredEditorExtension;
  t: Translate; language: string; theme: 'dark' | 'light'; previewAttachment(path: string): void; close(): void;
}) {
  const providers = useSyncExternalStore(notes.extensions.subscribe, notes.extensions.getSnapshot)
  const dialog = useRef<HTMLDialogElement>(null), list = useRef<HTMLDivElement>(null), active = useRef<EditorExtensionRun | undefined>(undefined)
  const [query, setQuery] = useState(''), [run, setRun] = useState<EditorExtensionRun>()
  const target = targets.action ?? targets.transform ?? targets.exporter!
  const entries = providers.filter(item => targets[item.kind] && item.workspaceId === target.context.workspaceId
    && item.surfaces.includes(target.context.surface) && `${item.label} ${item.description ?? ''}`.toLocaleLowerCase(language).includes(query.toLocaleLowerCase(language)))
  const choose = (provider: RegisteredEditorExtension) => {
    const captured = targets[provider.kind]
    if (!captured) return
    active.current?.dispose()
    const next = new EditorExtensionRun(notes.extensions, captured)
    active.current = next; setRun(next); void next.start(provider)
  }
  useEffect(() => {
    const element = dialog.current, invoker = document.activeElement
    element?.showModal()
    element?.querySelector<HTMLInputElement>('input[type="search"]')?.focus()
    const detach = notes.onDispose(() => active.current?.dispose())
    if (initial) choose(initial)
    return () => {
      detach(); active.current?.dispose(); element?.close()
      if (invoker instanceof HTMLElement && invoker.isConnected) invoker.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    // Choosing an action removes the focused search/list control. Keep keyboard
    // navigation inside the modal without focusing a committing action.
    if (run) dialog.current?.querySelector<HTMLButtonElement>('header button')?.focus()
  }, [run])
  const busy = () => active.current?.getSnapshot().phase === 'applying'
  return <dialog ref={dialog} className={`${css.locationDialog} ${css.reviewDialog} ${styles.dialog}`} aria-label={t(targets.action ? 'Selection extensions' : 'Document extensions')}
    onCancel={event => { if (busy()) event.preventDefault(); else close() }}>
    {run ? <ExtensionResult run={run} notes={notes} source={source} t={t} language={language} theme={theme} previewAttachment={previewAttachment} close={close} /> : <>
      <header><strong>{t(targets.action ? 'Selection extensions' : 'Document extensions')}</strong><button aria-label={t('Close document panel')} onClick={close}>×</button></header>
      <p className={styles.path}>{target.context.path || target.context.title || t('Untitled')}</p>
      <input type="search" aria-label={t('Search editor extensions')} placeholder={t('Search editor extensions')} value={query} onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.nativeEvent.isComposing) return; if (event.key === 'ArrowDown') { event.preventDefault(); list.current?.querySelector('button')?.focus() } else if (event.key === 'Enter' && entries[0]) { event.preventDefault(); const provider = notes.extensions.get(entries[0].workspaceId, entries[0].id); if (provider) choose(provider) } }} />
      <div ref={list} className={styles.providers} onKeyDown={event => {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
        const buttons = [...event.currentTarget.querySelectorAll('button')], current = buttons.indexOf(document.activeElement as HTMLButtonElement)
        event.preventDefault(); buttons[event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
      }}>
        {entries.map(item => <button key={item.id} onClick={() => { const provider = notes.extensions.get(item.workspaceId, item.id); if (provider) choose(provider) }}><span><strong>{item.label}</strong>{item.description && <small>{item.description}</small>}</span><small>{t(item.kind === 'action' ? 'Selection action' : item.kind === 'transform' ? 'Document transform' : 'Export document')}</small></button>)}
      </div>
      {!entries.length && <p role="status">{t('No matching editor extensions.')}</p>}
      {targets.action && <details><summary>{t('Selected text')}</summary><div className={css.selectionExcerpt}>{target.context.parts.map(part => <p key={part.id}>{part.text}</p>)}</div></details>}
    </>}
  </dialog>
}

function ExtensionResult({ run, notes, source, t, language, theme, previewAttachment, close }: {
  run: EditorExtensionRun; notes: DocumentSession; source?: EditorController; t: Translate; language: string;
  theme: 'dark' | 'light'; previewAttachment(path: string): void; close(): void;
}) {
  const state = useSyncExternalStore(run.subscribe, run.getSnapshot)
  useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  useSyncExternalStore(source?.subscribe ?? notes.subscribe, source?.getSnapshot ?? notes.getSnapshot as () => unknown)
  const [error, setError] = useState(''), [working, setWorking] = useState(false), [downloaded, setDownloaded] = useState(false), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const media = useMemo(() => ({ notes, preview: previewAttachment }), [notes, previewAttachment])
  const { preview, result } = state, busy = working || state.phase === 'applying'
  let stale = ''
  if (state.phase === 'ready') { try { run.target.check() } catch (error) { stale = error instanceof Error ? error.message : String(error) } }
  const perform = async (work: () => Promise<void>) => {
    setWorking(true); setError('')
    try { await work() } catch (error) { if (alive.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (alive.current) setWorking(false) }
  }
  const file = result?.kind === 'file' ? result : undefined
  const bytes = file ? typeof file.data === 'string' ? new TextEncoder().encode(file.data) : file.data : undefined
  const fileText = file && bytes && /^(?:text\/|application\/(?:json|xml))/.test(file.mediaType) ? new TextDecoder().decode(bytes.slice(0, 32768)) : undefined
  return <>
    <header><strong>{state.provider?.label ?? t('Document extensions')}</strong><button disabled={busy} aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <p className={styles.path}>{run.target.context.path || run.target.context.title || t('Untitled')}</p>
    {state.phase === 'running' && <p role="status">{t('Running editor extension…')}</p>}
    {result && 'summary' in result && <p className={css.reviewSummary}>{result.summary}</p>}
    {result?.kind === 'message' && <div className={styles.message}>{result.text}</div>}
    {preview?.proposal && <DocumentAppearance.Provider value={{ theme, editable: false }}><DocumentMedia.Provider value={media}><DocumentTranslation.Provider value={t}>
      <div className={css.reviewColumns} data-extension-rich><section aria-label={t('Before proposed changes')}><h3>{t('Before')}</h3><DocumentPreview document={preview.proposal.before} notes={notes} t={t} language={language} theme={theme} /></section>
        <section aria-label={t('After proposed changes')}><h3>{t('After')}</h3><DocumentPreview document={preview.proposal.after} notes={notes} t={t} language={language} theme={theme} /></section></div>
    </DocumentTranslation.Provider></DocumentMedia.Provider></DocumentAppearance.Provider>}
    {preview?.before !== undefined && <div className={`${css.reviewColumns} ${styles.textReview}`}><section aria-label={t('Before proposed changes')}><h3>{t('Before')}</h3><pre>{preview.before}</pre></section><section aria-label={t('After proposed changes')}><h3>{t('After')}</h3><pre>{preview.after}</pre></section></div>}
    {preview && state.phase === 'ready' && <p className={css.help}>{t('Review the changes before accepting. Your editor’s saving preference and undo history are preserved.')}</p>}
    {file && <section className={styles.export} aria-label={t('Export preview')}><strong>{file.name}</strong><small>{file.mediaType} · {t('{count} bytes', { count: bytes!.length })}</small>
      {fileText !== undefined && <pre>{fileText}</pre>}{bytes!.length > 32768 && fileText !== undefined && <p>{t('Preview shows the first 32 KiB. The download contains the complete file.')}</p>}
      <p className={css.help}>{t('Download a separate file. The original document stays unchanged.')}</p>
    </section>}
    {(error || state.error || stale) && <p role="alert">{t((error || state.error || stale) as MessageKey, {} as never)}</p>}
    {state.phase === 'accepted' && <p role="status">{t('Extension changes accepted.')}</p>}
    {state.phase === 'undone' && <p role="status">{t('Extension changes undone.')}</p>}
    {downloaded && <p role="status">{t('The export download has started.')}</p>}
    <footer><button disabled={busy} onClick={close}>{t(state.phase === 'ready' && preview ? 'Reject proposal' : state.phase === 'running' ? 'Cancel' : 'Close')}</button>
      {state.phase === 'ready' && preview && <button disabled={busy || !!stale} onClick={() => void perform(() => run.accept())}>{t(busy ? 'Applying…' : 'Accept changes')}</button>}
      {state.phase === 'accepted' && <button disabled={busy} onClick={() => void perform(() => run.undo())}>{t('Undo accepted changes')}</button>}
      {state.phase === 'ready' && file && <button disabled={busy || !!stale} onClick={() => void perform(async () => { const file = await run.file(); if (alive.current) { run.checkFile(file); downloadExtensionFile(file); setDownloaded(true) } })}>{t('Download export')}</button>}
    </footer>
  </>
}
