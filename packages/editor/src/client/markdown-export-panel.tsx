import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import type { DocumentSession } from './documents.js'
import { MarkdownExportRun, awaitMarkdownExport, type MarkdownExportFormat, type MarkdownExportPreview } from './markdown-export-run.js'
import { markdownExportCancelled, markdownExportChanged } from '../shared/markdown-export.js'
import { parseMarkdownReference } from './markdown-reference-views.js'
import { downloadPackage, renderDocumentFile } from './document-transfer.js'
import { defaultPdfOptions, downloadPdf, exportDocumentPdf, pdfAvailable, pdfReadingDocument, type PdfOptions } from './document-pdf.js'
import { DocumentPreview } from './document-preview.js'
import { DocumentAppearance, DocumentMedia, DocumentTranslation } from './document-context.js'
import { EditorExtensionDialog } from './editor-extension-dialog.js'
import { markdownExtensionTarget } from './editor-extension-target.js'
import type { RegisteredEditorExtension } from './editor-extensions.js'
import css from './document.module.css'
import styles from './markdown-export.module.css'
import { DocumentBundlePanel } from './document-bundle-panel.js'

const message = (error: unknown) => error instanceof Error ? error.message : String(error)
export function MarkdownExportPanel({ editor, notes, t, language, theme, previewAttachment, close }: {
  editor: EditorController; notes: DocumentSession; t: Translate; language: string; theme: 'dark' | 'light'; previewAttachment(path: string): void; close(): void;
}) {
  useSyncExternalStore(editor.subscribe, editor.getSnapshot)
  const providers = useSyncExternalStore(notes.extensions.subscribe, notes.extensions.getSnapshot)
  const [opening] = useState(() => { try { return { run: new MarkdownExportRun(editor, notes), extension: markdownExtensionTarget(editor, 'exporter', language, theme), error: '' } } catch (error) { return { error: message(error) } } })
  const dialog = useRef<HTMLDialogElement>(null), pending = useRef<AbortController>(undefined), mounted = useRef(false)
  const [format, setFormat] = useState<MarkdownExportFormat | 'bundle' | 'site' | `extension:${string}`>('markdown'), [attempt, retry] = useState(0)
  const [preview, setPreview] = useState<MarkdownExportPreview>(), [error, setError] = useState(opening.error), [busy, setBusy] = useState(false), [completed, setCompleted] = useState(false)
  const [pdf, setPdf] = useState<PdfOptions>(defaultPdfOptions), [extension, setExtension] = useState<RegisteredEditorExtension>()
  const builtin = format === 'markdown' || format === 'html' || format === 'pdf'
  const exporters = providers.filter(item => item.workspaceId === notes.info.workspaceId && item.kind === 'exporter' && item.surfaces.includes('markdown'))
  const provider = builtin ? undefined : notes.extensions.get(notes.info.workspaceId, format.slice('extension:'.length))
  const media = useMemo(() => ({ notes, preview: previewAttachment }), [notes, previewAttachment])
  const displayDocument = useMemo(() => preview?.displayDocument && (preview.format === 'pdf' ? pdfReadingDocument(preview.displayDocument, t('Attachment')) : preview.displayDocument), [preview, t])
  let changed = false
  try { opening.run?.check() } catch { changed = true }
  useEffect(() => {
    mounted.current = true; dialog.current?.showModal()
    const stop = notes.onDispose(() => pending.current?.abort())
    return () => { mounted.current = false; pending.current?.abort(); stop(); opening.run?.dispose() }
  }, [])
  useEffect(() => { if (format !== 'bundle' && format !== 'site') dialog.current?.showModal() }, [format === 'bundle' || format === 'site'])
  useEffect(() => {
    const controller = pending.current = new AbortController()
    setPreview(undefined); setError(opening.error); setCompleted(false)
    if (!opening.run || !builtin) { setBusy(false); return () => controller.abort() }
    setBusy(true)
    void opening.run.prepare(format, parseMarkdownReference, controller.signal).then(value => {
      if (mounted.current && !controller.signal.aborted) setPreview(value)
    }).catch(error => { if (mounted.current && pending.current === controller) setError(message(error)) })
      .finally(() => { if (mounted.current && pending.current === controller) setBusy(false) })
    return () => controller.abort()
  }, [format, attempt])
  const submit = async () => {
    if (!builtin) { if (provider && !changed) setExtension(provider); return }
    if (!preview || !opening.run || changed) return
    const controller = pending.current = new AbortController(), run = opening.run
    setBusy(true); setError(''); setCompleted(false)
    try {
      await run.verify(controller.signal)
      const bytes = format === 'pdf' ? await awaitMarkdownExport(exportDocumentPdf(notes, preview.document!, pdf, controller.signal, t('Attachment'), false), controller.signal)
        : await run.package((note, replacements) => renderDocumentFile(note, 'html', replacements, false), controller.signal)
      await run.verify(controller.signal)
      if (!mounted.current || controller.signal.aborted) throw new Error(markdownExportCancelled)
      if (format === 'pdf') downloadPdf(bytes, preview.title)
      else downloadPackage(bytes, preview.title, format)
      setCompleted(true)
    } catch (error) { if (mounted.current) setError(message(error)) }
    finally { if (mounted.current && pending.current === controller) setBusy(false) }
  }
  if (format === 'bundle' || format === 'site') return <DocumentBundlePanel notes={notes} editor={editor} t={t} reading={format === 'site'} back={() => setFormat('markdown')} close={close} />
  return <><dialog ref={dialog} className={`${css.locationDialog} ${styles.dialog}`} aria-label={t('Export document')} onCancel={close}>
    <header><strong>{t('Export document')}</strong><button aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <p className={styles.path}>{opening.run?.selection.path}</p>
    <label>{t('Export format')}<select aria-label={t('Export format')} value={format} disabled={busy} onChange={event => setFormat(event.target.value as typeof format)}>
      <option value="markdown">{t('Markdown')}</option><option value="html">{t('HTML')}</option>{pdfAvailable() && <option value="pdf">{t('PDF')}</option>}
      <option value="bundle">{t('Linked documents')}</option>
      <option value="site">{t('Reading website')}</option>
      {exporters.map(item => <option key={item.id} value={'extension:' + item.id}>{item.label}</option>)}
      {!builtin && !provider && <option value={format}>{t('Unavailable editor extension')}</option>}
    </select></label>
    {format === 'pdf' && <fieldset className={css.pdfOptions} disabled={busy}>
      <legend>{t('PDF layout')}</legend>
      <label>{t('Paper size')}<select aria-label={t('Paper size')} value={pdf.pageSize} onChange={event => { setPdf({ ...pdf, pageSize: event.target.value as PdfOptions['pageSize'] }); setCompleted(false) }}><option value="A4">{t('A4')}</option><option value="Letter">{t('Letter')}</option></select></label>
      <label>{t('Orientation')}<select aria-label={t('Orientation')} value={pdf.landscape ? 'landscape' : 'portrait'} onChange={event => { setPdf({ ...pdf, landscape: event.target.value === 'landscape' }); setCompleted(false) }}><option value="portrait">{t('Portrait')}</option><option value="landscape">{t('Landscape')}</option></select></label>
      <label>{t('Page margins')}<select aria-label={t('Page margins')} value={pdf.margin} onChange={event => { setPdf({ ...pdf, margin: event.target.value as PdfOptions['margin'] }); setCompleted(false) }}><option value="standard">{t('Standard margins')}</option><option value="narrow">{t('Narrow margins')}</option></select></label>
      <label className={css.pdfCheck}><input type="checkbox" checked={pdf.pageNumbers} onChange={event => { setPdf({ ...pdf, pageNumbers: event.target.checked }); setCompleted(false) }} />{t('Page numbers')}</label>
    </fieldset>}
    {preview && <>
      <p className={css.help}>{preview.format === 'pdf' ? t('PDF is a reading copy. Audio, video and file attachments are not embedded. Use a Markdown or HTML package to keep their files.') : t('{count} attachments included', { count: preview.assets.length })}</p>
      <details className={styles.details}><summary>{t('Conversion details')}</summary><ul>{preview.warnings.map(warning => <li key={warning}>{t(warning as MessageKey, {} as never)}</li>)}</ul></details>
      <details open><summary>{t(preview.document ? 'Reading copy preview' : 'Markdown source')}</summary><section className={styles.preview} aria-label={t('Export preview')}>
        {displayDocument ? <DocumentTranslation.Provider value={t}><DocumentMedia.Provider value={media}><DocumentAppearance.Provider value={{ theme, editable: false }}><DocumentPreview includeTitle={false} document={displayDocument} notes={notes} t={t} language={language} theme={theme} /></DocumentAppearance.Provider></DocumentMedia.Provider></DocumentTranslation.Provider> : <pre>{preview.source}</pre>}
      </section></details>
    </>}
    {!builtin && <p className={css.help}>{provider?.description || t('Preview the module’s export before downloading a separate file.')}</p>}
    {busy && <p role="status">{t('Preparing document…')}</p>}
    {(changed || error) && <p role="alert">{t((changed ? markdownExportChanged : error) as MessageKey, {} as never)}</p>}
    {completed && <p role="status">{t(format === 'pdf' ? 'The PDF is ready. Your original document is unchanged.' : 'The document package is ready. Your original document is unchanged.')}</p>}
    <footer><button onClick={() => busy ? pending.current?.abort() : close()}>{t(busy ? 'Cancel export' : 'Cancel')}</button>
      {!preview && builtin && !busy && !changed && opening.run && <button onClick={() => retry(value => value + 1)}>{t('Retry')}</button>}
      <button disabled={busy || changed || !opening.run || (builtin ? !preview : !provider)} onClick={() => void submit()}>{t(!builtin ? 'Preview export' : format === 'pdf' ? 'Export PDF' : 'Download package')}</button>
    </footer>
  </dialog>{extension && opening.extension && <EditorExtensionDialog notes={notes} source={editor} targets={{ exporter: opening.extension }} initial={extension} t={t} language={language} theme={theme} previewAttachment={previewAttachment} close={() => setExtension(undefined)} />}</>
}
