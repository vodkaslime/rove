import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { type NoteDocument } from '../shared/document.js'
import { DocumentImportPreview } from './document-import-preview.js'
import type { ExportFormat } from '../shared/document-portability.js'
import { hasPendingAttachments } from '../shared/document-attachments.js'
import type { DocumentSession } from './documents.js'
import { conversionWarnings, downloadPackage, exportDocumentPackage, previewDocumentImport, type ImportPreview } from './document-transfer.js'
import { defaultPdfOptions, downloadPdf, exportDocumentPdf, pdfAvailable, pdfWarnings, type PdfOptions } from './document-pdf.js'
import css from './document.module.css'
import { EditorExtensionDialog } from './editor-extension-dialog.js'
import { nativeExtensionTarget } from './editor-extension-target.js'
import type { RegisteredEditorExtension } from './editor-extensions.js'
import { encodeDocumentBundle, type DocumentBundle } from '../shared/document-bundle.js'
import type { CollectionIssue } from '../shared/markdown-collection.js'
import { previewCollectionImport } from './markdown-collection-import.js'
import { BundleContents, DocumentBundlePanel } from './document-bundle-panel.js'
import { downloadImportImages, importImageUrls, type ImageImport } from './import-web-images.js'

export function DocumentTransferPanel({ notes, mode, folder, t, language, theme, previewAttachment, imported, close }: { notes: DocumentSession; mode: 'import' | 'export'; folder: string; t: Translate; language: string; theme: 'dark' | 'light'; previewAttachment(path: string): void; imported?(path?: string): void; close(): void }) {
  const state = useSyncExternalStore(notes.subscribe, notes.getSnapshot), dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null), directoryInput = useRef<HTMLInputElement>(null), [selectedNames, setSelectedNames] = useState<string[]>([])
  const [format, setFormat] = useState<ExportFormat | 'pdf' | 'bundle' | 'site' | `extension:${string}`>('markdown'), [preview, setPreview] = useState<ImportPreview>()
  const [bundle, setBundle] = useState<{ content: DocumentBundle; file: File; issues: CollectionIssue[] }>(), [recoveries, setRecoveries] = useState<{ key: string; folder: string }[]>([])
  const providers = useSyncExternalStore(notes.extensions.subscribe, notes.extensions.getSnapshot)
  const exporters = providers.filter(item => item.workspaceId === notes.info.workspaceId && item.kind === 'exporter' && item.surfaces.includes('document'))
  const [extensionTarget] = useState(() => { try { return mode === 'export' ? nativeExtensionTarget(notes, 'exporter', language, theme) : undefined } catch { return undefined } })
  const [extension, setExtension] = useState<RegisteredEditorExtension>()
  const builtin = format === 'markdown' || format === 'html' || format === 'pdf'
  const provider = !builtin ? notes.extensions.get(notes.info.workspaceId, format.slice('extension:'.length)) : undefined
  const [pdf, setPdf] = useState<PdfOptions>(defaultPdfOptions), running = useRef<AbortController>(undefined)
  const [snapshot] = useState<{ document: NoteDocument; revision: number; epoch: number } | undefined>(() => state.current ? { document: structuredClone(state.current.document), revision: state.revision, epoch: state.epoch } : undefined)
  const [destination, setDestination] = useState(folder), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [completed, setCompleted] = useState(false)
  const selection = useRef(0), mounted = useRef(false), [selecting, setSelecting] = useState(false)
  const selectedFiles = useRef<{ files: File[]; directory: boolean } | undefined>(undefined)
  const [singleMarkdown, setSingleMarkdown] = useState(false), [importFormat, setImportFormat] = useState<'document' | 'markdown'>('markdown')
  const downloadedImages = useRef(new Map<string, File>()), [preparingImages, setPreparingImages] = useState(false)
  const [imageProgress, setImageProgress] = useState(0), [localImages, setLocalImages] = useState(0)
  const imageInput = useMemo<ImageImport | undefined>(() => preview ? { kind: 'document', preview } : bundle ? { kind: 'bundle', bundle: bundle.content } : undefined, [preview, bundle])
  const webImages = useMemo(() => imageInput ? importImageUrls(imageInput) : [], [imageInput])
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; selection.current++ } }, [])
  const dismiss = () => { selection.current++; running.current?.abort(); close() }
  const current = snapshot && state.documents[snapshot.document.id]
  const changed = mode === 'export' && (!current || current.revision !== snapshot?.revision || current.epoch !== snapshot?.epoch)
  const pending = mode === 'export' && (current?.uploading || snapshot && hasPendingAttachments(snapshot.document.blocks))
  const warnings = mode === 'import' ? preview?.warnings ?? [] : snapshot ? format === 'pdf' ? pdfWarnings(snapshot.document) : format === 'markdown' || format === 'html' ? conversionWarnings(snapshot.document, format) : [] : []
  useEffect(() => { dialog.current?.showModal(); return () => running.current?.abort() }, [format === 'bundle' || format === 'site'])
  useEffect(() => {
    let live = true
    if (mode === 'import') void notes.bundleImports().then(result => { if (live) { setRecoveries(result.entries); if (result.errors.length) setError(result.errors[0]!.message) } }).catch(error => { if (live) setError(error instanceof Error ? error.message : String(error)) })
    return () => { live = false }
  }, [])
  const select = async (files: File[], directory = false, representation: 'document' | 'markdown' = 'markdown') => {
    const selected = ++selection.current, current = () => mounted.current && selected === selection.current
    setBusy(true); setSelecting(true); setError(''); setPreview(undefined); setBundle(undefined)
    downloadedImages.current = new Map(); setImageProgress(0); setLocalImages(0)
    try {
      const collection = await previewCollectionImport(files, directory, { keepSingle: representation === 'markdown' })
      if (!current()) return
      if (collection) { setBundle({ content: collection.bundle, file: collection.file, issues: collection.issues }); setSingleMarkdown(collection.singleMarkdown === true); return }
      if (representation === 'markdown') setSingleMarkdown(false)
      const preview = await previewDocumentImport(files)
      if (current()) setPreview(preview)
    }
    catch (error) { if (current()) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (current()) { setBusy(false); setSelecting(false) } }
  }
  const choose = (files: File[], directory = false) => {
    selectedFiles.current = { files, directory }
    const single = files.length === 1 && /\.zip$/i.test(files[0]!.name)
      || files.filter(file => /\.(md|markdown|html?|docx|rove\.json)$/i.test(file.name)).length === 1 && files.some(file => /\.(md|markdown)$/i.test(file.name))
    setSingleMarkdown(!directory && single); setImportFormat('markdown')
    void select(files, directory)
  }
  const changeImportFormat = (representation: 'document' | 'markdown') => {
    const selected = selectedFiles.current
    if (!selected || busy) return
    setImportFormat(representation); void select(selected.files, selected.directory, representation)
  }
  const prepareImages = async () => {
    if (busy || !imageInput) return
    const selected = selection.current, controller = running.current = new AbortController()
    const current = () => mounted.current && selection.current === selected && running.current === controller && !controller.signal.aborted
    setBusy(true); setPreparingImages(true); setError('')
    try {
      const prepared = await downloadImportImages(imageInput, notes, downloadedImages.current, controller.signal, done => { if (current()) setImageProgress(done) })
      if (!current()) return
      if (prepared.kind === 'document') setPreview(prepared.preview)
      else {
        const bytes = await encodeDocumentBundle(prepared.bundle)
        if (!current()) return
        setBundle({ content: prepared.bundle, file: new File([new Uint8Array(bytes)], 'local-images.zip', { type: 'application/zip' }), issues: bundle?.issues ?? [] })
      }
      setLocalImages(webImages.length)
    } catch (failure) { if (current()) setError(failure instanceof Error ? failure.message : String(failure)) }
    finally { if (running.current === controller) { running.current = undefined; if (mounted.current) { setBusy(false); setPreparingImages(false) } } }
  }
  const cancelImages = () => { running.current?.abort(); running.current = undefined; setBusy(false); setPreparingImages(false) }
  const importBundle = async (file: File | string) => {
    const result = await notes.importBundle(file, destination)
    if (result.complete) { imported?.(result.root); close() }
    else {
      setError(result.error || 'The linked bundle import is incomplete. Resume it from this panel.')
      setRecoveries((await notes.bundleImports()).entries)
    }
  }
  const submit = async () => {
    if (busy) return
    if (mode === 'export' && !builtin) {
      if (provider && extensionTarget && !changed && !pending) setExtension(provider)
      return
    }
    setBusy(true); setError(''); setCompleted(false)
    const controller = running.current = new AbortController()
    try {
      if (mode === 'import' && bundle) await importBundle(bundle.file)
      else if (mode === 'import' && preview && !preview.missing.length) { await notes.importDocument(preview.document, preview.attachments, destination); imported?.(); close() }
      else if (mode === 'export' && snapshot && !changed && !pending && (format === 'pdf' || format === 'markdown' || format === 'html')) {
        const bytes = format === 'pdf' ? await exportDocumentPdf(notes, snapshot.document, pdf, controller.signal, t('Attachment')) : await exportDocumentPackage(notes, snapshot.document, format)
        const latest = notes.document(snapshot.document.id)
        if (!latest || latest.revision !== snapshot.revision || latest.epoch !== snapshot.epoch) throw new Error('The document changed after this preview opened. Close this panel and export again.')
        if (controller.signal.aborted) throw new Error('PDF export was cancelled.')
        if (format === 'pdf') downloadPdf(bytes, snapshot.document.title)
        else downloadPackage(bytes, snapshot.document.title, format)
        setCompleted(true)
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
      if (mode === 'import') try { setRecoveries((await notes.bundleImports()).entries) } catch {}
    }
    finally { if (running.current === controller) running.current = undefined; setBusy(false) }
  }
  if (format === 'bundle' || format === 'site') return <DocumentBundlePanel notes={notes} t={t} reading={format === 'site'} back={() => setFormat('markdown')} close={close} />
  return <><dialog ref={dialog} className={`${css.locationDialog} ${css.transferDialog}`} aria-label={t(mode === 'import' ? 'Import document' : 'Export document')} onCancel={event => { if (busy && !selecting && !preparingImages) { event.preventDefault(); if (format === 'pdf') running.current?.abort() } else dismiss() }}>
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      <header><strong>{t(mode === 'import' ? 'Import document' : 'Export document')}</strong><button type="button" disabled={busy && !selecting && !preparingImages} aria-label={t('Close document panel')} onClick={dismiss}>×</button></header>
      {mode === 'import' ? <>
        {!!recoveries.length && <section aria-label={t('Interrupted bundle imports')}><strong>{t('Interrupted bundle imports')}</strong>{recoveries.map(entry => <p key={entry.key}><small>{entry.folder}</small><button type="button" disabled={busy} onClick={() => {
          setBusy(true); setError(''); void importBundle(entry.key).catch(error => setError(error instanceof Error ? error.message : String(error))).finally(() => setBusy(false))
        }}>{t('Resume import')}</button></p>)}</section>}
        <p className={css.help}>{t('Choose a Word (.docx), Markdown, HTML or Rove document. You can also import a Markdown collection from files, a folder or a ZIP archive.')}</p>
        <div className={css.transferFiles}><span>{t('Document and attachments')}</span>
          <input ref={input} hidden aria-label={t('Document and attachments')} type="file" multiple disabled={busy} onChange={event => {
            const files = Array.from(event.target.files ?? []); if (files.length) { setSelectedNames(files.map(file => file.name)); choose(files) }; event.target.value = ''
          }} />
          <input ref={node => { directoryInput.current = node; node?.setAttribute('webkitdirectory', '') }} hidden aria-label={t('Markdown folder')} type="file" multiple disabled={busy} onChange={event => {
            const files = Array.from(event.target.files ?? []); if (files.length) { setSelectedNames([files[0]!.webkitRelativePath.split('/')[0] || files[0]!.name]); choose(files, true) }; event.target.value = ''
          }} />
          <div className={css.transferChoices}><button type="button" disabled={busy} onClick={() => input.current?.click()}>{t(selectedNames.length ? 'Choose different files' : 'Choose files')}</button>
          <button type="button" disabled={busy} onClick={() => directoryInput.current?.click()}>{t('Choose Markdown folder')}</button></div>
          {!!selectedNames.length && <small aria-label={t('Selected files')}>{selectedNames.length > 3 ? t('{count} files selected', { count: selectedNames.length }) : selectedNames.join(', ')}</small>}
        </div>
        {singleMarkdown && <label>{t('Import as')}<select aria-label={t('Import as')} value={importFormat} disabled={busy} onChange={event => changeImportFormat(event.target.value as 'document' | 'markdown')}>
          <option value="markdown">{t('Original Markdown')}</option><option value="document">{t('Rove document')}</option>
        </select></label>}
        {singleMarkdown && <p className={css.help}>{t('Rove document converts the content into editable blocks. Original Markdown keeps the source and selected files together in a new local folder.')}</p>}
        <label>{t('Location')}<select aria-label={t('Location')} value={destination} disabled={busy} onChange={event => setDestination(event.target.value)}>{state.folders.map(path => <option key={path} value={path}>{path}</option>)}</select></label>
        {(!!webImages.length || !!localImages) && <section className={css.importImages} aria-label={t('Imported web images')}>
          {!!webImages.length && <>
            <p className={css.help}>{t('{count} web images. Download local copies to keep them available offline.', { count: webImages.length })}</p>
            <div className={css.transferChoices}><button type="button" disabled={busy} onClick={() => void prepareImages()}>{t('Download remote images')}</button>
              {preparingImages && <button type="button" onClick={cancelImages}>{t('Cancel download')}</button>}</div>
            {preparingImages && <small role="status">{t('Preparing images: {done} of {total}', { done: imageProgress, total: webImages.length })}</small>}
          </>}
          {!!localImages && <p role="status" className={css.help}>{t('{count} images ready for local import. No files are saved until you import.', { count: localImages })}</p>}
        </section>}
        {bundle && <><BundleContents bundle={bundle.content} t={t} /><p className={css.help}>{t('Import into a new folder. Existing files stay unchanged; included document links and local attachments are relocated together.')}</p></>}
        {bundle?.content.collection && <section className={css.collectionReview} aria-label={t('Markdown collection review')}>
          <details className={css.collectionDetails}><summary>{t('About this import')}</summary>
            <p className={css.help}>{t('Keep Markdown files and folders. Wiki destinations are made relative; aliases, anchors, metadata and other source text are preserved.')}</p>
            <p className={css.help}>{t('Other files are kept as attachments. External app settings, hidden files, generated directories and native Rove documents are skipped. Canvas layouts, plugin syntax and raw HTML references are not converted.')}</p>
            <p className={css.help}>{t('Up to 2,047 files and 64 MiB total, with up to 1 MiB per Markdown file.')}</p>
          </details>
          {!!bundle.issues.length && <><strong>{t('{count} items to review', { count: bundle.issues.length })}</strong><p className={css.help}>{t('Missing and ambiguous Wiki links stay unresolved. Links outside the collection are unchanged; review them before opening.')}</p>
            <ul>{bundle.issues.slice(0, 200).map((issue, index) => <li key={index}><small>{t(issue.kind === 'excluded' ? 'Skipped file' : issue.kind === 'ambiguous' ? 'Ambiguous link' : issue.kind === 'outside' ? 'Link outside collection' : 'Missing file')}</small><span>{issue.path}{issue.target ? ' → ' + issue.target : ''}</span></li>)}</ul>
            {bundle.issues.length > 200 && <p className={css.help}>{t('Showing the first 200 review items. Download the full list to inspect every entry.')}</p>}
            <button type="button" onClick={() => {
              const url = URL.createObjectURL(new Blob([JSON.stringify(bundle.issues, null, 2)], { type: 'application/json' })), link = document.createElement('a')
              link.href = url; link.download = 'markdown-import-review.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 60000)
            }}>{t('Download import review')}</button>
          </>}
        </section>}
        {preview && <DocumentImportPreview preview={preview} t={t} language={language} theme={theme} />}
        {!!preview?.missing.length && <div role="alert"><p>{t('These attachments are missing. Select the document together with these files before importing.')}</p><ul>{preview.missing.map((name, index) => <li key={index}>{name}</li>)}</ul></div>}
      </> : <>
        <p>{snapshot?.document.title}</p>
        <label>{t('Export format')}<select aria-label={t('Export format')} disabled={busy} value={format} onChange={event => { setFormat(event.target.value as typeof format); setCompleted(false) }}><option value="markdown">{t('Markdown')}</option><option value="html">{t('HTML')}</option>{pdfAvailable() && <option value="pdf">{t('PDF')}</option>}<option value="bundle">{t('Linked documents')}</option><option value="site">{t('Reading website')}</option>{exporters.map(item => <option key={item.id} value={'extension:' + item.id}>{item.label}</option>)}{!builtin && !provider && <option value={format}>{t('Unavailable editor extension')}</option>}</select></label>
        {format === 'pdf' ? <fieldset className={css.pdfOptions} disabled={busy}>
          <legend>{t('PDF layout')}</legend>
          <label>{t('Paper size')}<select aria-label={t('Paper size')} value={pdf.pageSize} onChange={event => { setPdf({ ...pdf, pageSize: event.target.value as PdfOptions['pageSize'] }); setCompleted(false) }}><option value="A4">{t('A4')}</option><option value="Letter">{t('Letter')}</option></select></label>
          <label>{t('Orientation')}<select aria-label={t('Orientation')} value={pdf.landscape ? 'landscape' : 'portrait'} onChange={event => { setPdf({ ...pdf, landscape: event.target.value === 'landscape' }); setCompleted(false) }}><option value="portrait">{t('Portrait')}</option><option value="landscape">{t('Landscape')}</option></select></label>
          <label>{t('Page margins')}<select aria-label={t('Page margins')} value={pdf.margin} onChange={event => { setPdf({ ...pdf, margin: event.target.value as PdfOptions['margin'] }); setCompleted(false) }}><option value="standard">{t('Standard margins')}</option><option value="narrow">{t('Narrow margins')}</option></select></label>
          <label className={css.pdfCheck}><input type="checkbox" checked={pdf.pageNumbers} onChange={event => { setPdf({ ...pdf, pageNumbers: event.target.checked }); setCompleted(false) }} />{t('Page numbers')}</label>
        </fieldset> : <p className={css.help}>{builtin ? t('Download a ZIP containing the converted document, local attachments and the original Rove document. Extract it before opening the converted file.') : provider?.description || t('Preview the module’s export before downloading a separate file.')}</p>}
        {changed && <p role="alert">{t('The document changed after this preview opened. Close this panel and export again.')}</p>}
        {pending && <p role="alert">{t('Wait for attachments to finish uploading before exporting.')}</p>}
      </>}
      {!!warnings.length && <details className={css.transferWarnings} open><summary>{t('Conversion details')}</summary><ul>{warnings.map(warning => <li key={warning}>{t(warning as MessageKey, {} as never)}</li>)}</ul></details>}
      {!!preview?.diagnostics?.length && <details className={css.transferWarnings}><summary>{t('Word converter messages')}</summary><p>{t('These technical details come from the Word converter and may be in English.')}</p><ul>{preview.diagnostics.map((message, index) => <li key={index}>{message}</li>)}</ul></details>}
      {busy && !preparingImages && <p role="status">{t('Preparing document…')}</p>}
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
      {completed && <p role="status">{t(format === 'pdf' ? 'The PDF is ready. Your original document is unchanged.' : 'The document package is ready. Your original document is unchanged.')}</p>}
      <footer><button type="button" disabled={busy && !selecting && !preparingImages && format !== 'pdf'} onClick={() => busy && !selecting && !preparingImages ? running.current?.abort() : dismiss()}>{t(busy && format === 'pdf' ? 'Cancel export' : 'Cancel')}</button><button type="submit" disabled={busy || (mode === 'import' ? !bundle && (!preview || !!preview.missing.length) : !snapshot || !!changed || !!pending || !builtin && (!provider || !extensionTarget))}>{t(mode === 'import' ? singleMarkdown && importFormat === 'markdown' ? 'Import Markdown' : bundle ? bundle.content.collection ? 'Import Markdown collection' : 'Import linked documents' : 'Import as new document' : !builtin ? 'Preview export' : format === 'pdf' ? 'Export PDF' : 'Download package')}</button></footer>
    </form>
  </dialog>{extension && extensionTarget && <EditorExtensionDialog notes={notes} targets={{ exporter: extensionTarget }} initial={extension} t={t} language={language} theme={theme} previewAttachment={previewAttachment} close={() => setExtension(undefined)} />}</>
}
