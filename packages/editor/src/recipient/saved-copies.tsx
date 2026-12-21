import { useEffect, useMemo, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { DocumentRecipient } from '../client/document-recipient.js'
import { prepareRecipientCopy, RecipientCopyStorage, type RecipientSavedCopy, type RecipientSavedCopySummary } from '../client/recipient-saved-copy.js'
import { DocumentPreview } from '../client/document-preview.js'
import { DocumentAppearance, DocumentMedia, DocumentTranslation } from '../client/document-context.js'
import { ImportResources } from '../client/document-import-resources.js'
import { importMarkdown } from '../client/document-transfer.js'
import { PreviewBoundary } from '../client/document-history.js'
import { documentAssetUrls } from '../shared/document-portability.js'
import { documentAsset } from '../shared/media.js'
import { markdownResourceLink, markdownMediaResources, resourceUrl } from '../shared/markdown-resources.js'
import type { DocumentBlock, NoteDocument } from '../shared/document.js'
import { inlineImage, mapInlineImages } from '../shared/document-inline-images.js'

const storage = new RecipientCopyStorage()
const message = (error: unknown) => error instanceof Error ? error.message : String(error)
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), link = document.createElement('a')
  link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function SaveRecipientCopy({ recipient, t, disabled }: { recipient: DocumentRecipient; t: Translate; disabled: boolean }) {
  const [progress, setProgress] = useState<{ completed: number; total: number; bytes: number }>(), [error, setError] = useState(''), [saved, setSaved] = useState(false)
  const [cancelled, setCancelled] = useState(false)
  const pending = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => pending.current?.abort(), [])
  const save = async () => {
    if (pending.current) return
    const controller = pending.current = new AbortController()
    setError(''); setSaved(false); setCancelled(false); setProgress({ completed: 0, total: 0, bytes: 0 })
    try {
      const native = recipient.editor.documents.getSnapshot().current, source = recipient.editor.recoveryDraft()
      const document = recipient.kind === 'native' && native ? { kind: 'native' as const, record: structuredClone(native) }
        : { kind: 'markdown' as const, record: { path: source.path, text: source.text, version: source.version ?? recipient.transport.opened.record.version } }
      const nativeBase = native && recipient.editor.documents.document(native.document.id)?.base
      const base = recipient.kind === 'native' ? nativeBase && { kind: 'native' as const, record: nativeBase }
        : !source.unbased && source.version ? { kind: 'markdown' as const, record: { path: source.path, text: source.base, version: source.version } } : undefined
      const copy = await prepareRecipientCopy(recipient.transport, document, controller.signal, setProgress, base)
      await storage.put(copy, controller.signal)
      setSaved(true)
    } catch (error) { if (!controller.signal.aborted) setError(message(error)); else setCancelled(true) }
    finally { if (pending.current === controller) { pending.current = undefined; setProgress(undefined) } }
  }
  return <details className="recipient-save-copy" onKeyDown={event => { if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus() } }}><summary>{t('Offline reading')}</summary><div className="recipient-save-panel">
    <p>{t('Save this reading copy and shared attachments in this browser. Private writing recovery stays separate. External media and unshared files are not included.')}</p>
    <button disabled={disabled || !!progress} onClick={() => void save()}>{t(error ? 'Retry saving offline copy' : saved ? 'Update offline copy' : 'Save reading copy offline')}</button>
    {progress && <><span role="status">{t('Saving attachments: {completed} of {total}', progress)}</span><button onClick={() => pending.current?.abort()}>{t('Cancel')}</button></>}
    {saved && <p role="status">{t('Reading copy saved on this device. Reopen it from Offline reading copies without an invitation.')}</p>}
    {cancelled && <p role="status">{t('Offline saving cancelled. Your previous copy is unchanged.')}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </div></details>
}

export function SavedRecipientCopies({ t, open }: { t: Translate; open(copy: RecipientSavedCopy): void }) {
  const [rows, setRows] = useState<RecipientSavedCopySummary[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false), [confirm, setConfirm] = useState<string>()
  const refresh = async () => { try { setRows(await storage.list()); setError('') } catch (error) { setError(message(error)) } }
  useEffect(() => { void refresh(); const changed = () => { void refresh() }; window.addEventListener('focus', changed); return () => window.removeEventListener('focus', changed) }, [])
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(''); try { await work() } catch (error) { setError(message(error)) } finally { setBusy(false) } }
  return <section className="recipient-local" aria-label={t('Offline reading copies')}>
    <header><h2>{t('Offline reading copies')}</h2><button disabled={busy} onClick={() => void refresh()}>{t('Refresh')}</button></header>
    <p>{t('Saved reading copies include shared media and work without an invitation. Clearing browser data removes them. Download files to keep an independent copy.')}</p>
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {!rows.length && !error && <p>{t('No offline reading copies yet. Open an invitation to save one.')}</p>}
    {rows.map(row => <article className="recipient-saved-row" key={row.id}>
      <strong>{row.title}</strong><small>{new Date(row.savedAt).toLocaleString()} · {t('{count} attachments included', { count: row.count })} · {(row.bytes / 1048576).toFixed(1)} MiB</small>
      <div><button disabled={busy} onClick={() => void run(async () => open(await storage.get(row.id)))}>{t('Read offline copy')}</button>
        <button disabled={busy} onClick={() => setConfirm(row.id)}>{t('Remove offline copy')}</button></div>
      {confirm === row.id && <div><p>{t('Remove this reading copy and its saved attachments? Private recovery and the owner document are kept.')}</p>
        <button disabled={busy} onClick={() => void run(async () => { await storage.remove(row.id); setConfirm(undefined); await refresh() })}>{t('Remove')}</button><button disabled={busy} onClick={() => setConfirm(undefined)}>{t('Cancel')}</button></div>}
    </article>)}
  </section>
}

function SavedCopyContent({ copy, t, language, theme }: { copy: RecipientSavedCopy; t: Translate; language: string; theme: 'light' | 'dark' }) {
  const presentation = useMemo(() => {
    const files = new Map<string, File>(), aliases = new Map<string, string>(), byPath = new Map(copy.attachments.map(({ resource, blob }) => [resource.path, new File([blob], resource.name, { type: resource.mediaType })]))
    for (const [path, file] of byPath) {
      const canonical = resourceUrl(path), relative = markdownResourceLink(copy.document.record.path, path, '', true).slice(4, -1)
      files.set(path, file); files.set(canonical, file); files.set(relative, file); aliases.set(relative, canonical)
    }
    let document: NoteDocument; const warnings = new Set<string>()
    if (copy.document.kind === 'native') {
      document = copy.document.record.document
      for (const url of documentAssetUrls(document)) { const file = byPath.get(documentAsset(url)!.path); if (file) files.set(url, file) }
    } else {
      const { path, text } = copy.document.record
      for (const row of markdownMediaResources(path, text)) { const file = row.path && byPath.get(row.path); if (file) files.set(row.href, file) }
      const time = new Date(copy.savedAt).toISOString()
      document = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: path.split('/').at(-1)!,
        createdAt: time, updatedAt: time, tags: [], properties: {}, blocks: importMarkdown(text, path, warnings) }
      // Reading conversion produces relative Markdown media URLs. The original
      // PDF presenter requires a canonical local resource URL. Adapt presentation
      // references only; the stored source and downloaded bytes stay exact.
      const canonical = (url: string) => aliases.get(url) ?? url
      const visit = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.map(block => ({ ...block,
        ...(block.props && typeof block.props.url === 'string' ? { props: { ...block.props, url: canonical(block.props.url) } } : {}),
        ...(block.content !== undefined ? { content: mapInlineImages(block.content, props => inlineImage({ ...props, url: canonical(props.url) })) } : {}),
        ...(block.children ? { children: visit(block.children) } : {}),
      }))
      document = { ...document, blocks: visit(document.blocks) }
    }
    return { document, warnings: [...warnings], resources: new ImportResources(files) }
  }, [copy])
  useEffect(() => () => presentation.resources.dispose(), [presentation])
  const media = useMemo(() => ({ notes: presentation.resources.files }), [presentation])
  return <><DocumentTranslation.Provider value={t}><DocumentAppearance.Provider value={{ theme, editable: false }}><DocumentMedia.Provider value={media}>
    <DocumentPreview document={presentation.document} includeTitle={copy.document.kind === 'native'} resources={presentation.resources.files} t={t} language={language} theme={theme} />
  </DocumentMedia.Provider></DocumentAppearance.Provider></DocumentTranslation.Provider>
    {presentation.warnings.map(warning => <p key={warning}>{t(warning as MessageKey, {} as never)}</p>)}
  </>
}

export function SavedRecipientCopyView({ copy, t, language, theme, close, edit, busy, error }: { copy: RecipientSavedCopy; t: Translate; language: string; theme: 'light' | 'dark'; close(): void; edit(): void; busy: boolean; error: string }) {
  const source = copy.document.kind === 'native' ? JSON.stringify(copy.document.record.document, null, 2) + '\n' : copy.document.record.text
  return <section className="recipient-saved-view" aria-label={t('Offline reading copy')}>
    <header className="recipient-tools"><span>{t('Offline reading copy')} · {new Date(copy.savedAt).toLocaleString()}</span>
      <button onClick={() => download(new Blob([source], { type: copy.document.kind === 'native' ? 'application/json' : 'text/markdown' }), copy.document.record.path.split('/').at(-1)!)}>{t('Download document copy')}</button>
      <button disabled={busy} onClick={edit}>{t('Edit private copy')}</button>
      <button disabled={busy} onClick={close}>{t('Close document')}</button></header>
    {error && <p role="alert" className="recipient-message">{t(error as MessageKey, {} as never)}</p>}
    <div className="recipient-saved-scroll"><p className="recipient-message">{t('This is a saved reading copy. It does not fetch new content or send changes to the owner.')}</p>
      <PreviewBoundary t={t}><SavedCopyContent copy={copy} t={t} language={language} theme={theme} /></PreviewBoundary>
      {!!copy.attachments.length && <section className="recipient-saved-files" aria-label={t('Saved attachments')}><h2>{t('Saved attachments')}</h2>
        {copy.attachments.map(({ resource, blob }) => <button key={resource.path} onClick={() => download(blob, resource.name)}>{resource.name}</button>)}
      </section>}
    </div>
  </section>
}
