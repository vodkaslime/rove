import { PublicationControls } from './document-publication-panel.js'
import type { PublicationInput, ReadingPublication } from '../shared/document-publication.js'
import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { DocumentSession } from './documents.js'
import type { EditorController } from './controller.js'
import { DocumentBundleRun } from './document-bundle-run.js'
import { bundleSummary, type DocumentBundle } from '../shared/document-bundle.js'
import { downloadPackage } from './document-transfer.js'
import { prepareReadingSite } from './document-site.js'
import { encodeReadingSite, type ReadingSite } from '../shared/document-site.js'
import css from './document.module.css'
import publicationCss from './document-publication.module.css'

export function BundleContents({ bundle, t, attachmentCount = bundle.assets.size }: { bundle: DocumentBundle; t: Translate; attachmentCount?: number }) {
  const count = <>{bundle.notes.length === 1 ? t('1 document included') : t('{count} documents included', { count: bundle.notes.length })} · {attachmentCount === 1 ? t('1 attachment included') : t('{count} attachments included', { count: attachmentCount })}</>
  const list = <ul>{bundle.notes.map(note => <li key={note.path}><strong>{bundleSummary(note).title}</strong><small>{note.path}</small></li>)}</ul>
  return <section className={css.bundleContents} aria-label={t('Included documents')}>
    {bundle.collection ? <details><summary>{count}</summary>{list}</details> : <><p>{count}</p>{list}</>}
  </section>
}
export function DocumentBundlePanel({ notes, editor, t, reading = false, publication, back, close }: { notes: DocumentSession; editor?: EditorController; t: Translate; reading?: boolean; publication?: ReadingPublication; back(): void; close(): void }) {
  const [opening] = useState(() => { try { return { run: new DocumentBundleRun(notes, editor), error: '' } } catch (error) { return { error: String(error instanceof Error ? error.message : error) } } })
  const dialog = useRef<HTMLDialogElement>(null), pending = useRef<AbortController>(undefined), mounted = useRef(false)
  const [bundle, setBundle] = useState<DocumentBundle>(), [busy, setBusy] = useState(false), [error, setError] = useState(opening.error), [complete, setComplete] = useState(false)
  const [sharing, setSharing] = useState(!!publication), [publishing, setPublishing] = useState(false)
  const [site, setSite] = useState<ReadingSite>()
  useEffect(() => {
    mounted.current = true; dialog.current?.showModal()
    const controller = pending.current = new AbortController()
    if (opening.run) {
      setBusy(true)
      void opening.run.prepare(controller.signal).then(async value => {
        const prepared = reading ? await prepareReadingSite(value, controller.signal) : undefined
        await opening.run!.verify(controller.signal)
        if (mounted.current && !controller.signal.aborted) { setBundle(value); setSite(prepared) }
      })
        .catch(error => { if (mounted.current) setError(error instanceof Error ? error.message : String(error)) })
        .finally(() => { if (mounted.current) setBusy(false) })
    }
    return () => { mounted.current = false; controller.abort(); pending.current?.abort(); opening.run?.dispose() }
  }, [])
  const submit = async (publish?: Pick<PublicationInput, 'hours' | 'id' | 'version'>) => {
    if (!opening.run || !bundle) return
    const controller = pending.current = new AbortController()
    setBusy(true); setPublishing(!!publish); setError(''); setComplete(false)
    try {
      const bytes = await opening.run.package(controller.signal, reading ? async () => {
        if (!site) throw new Error('Prepare the document export first.')
        return encodeReadingSite({ ...site, warnings: site.warnings.map(key => t(key as MessageKey, {} as never)) }, {
          language: document.documentElement.lang || 'en', documents: t('Documents'), search: t('Search this collection'),
          noResults: t('No matching documents'), results: t('{count} matching documents', { count: '{count}' }), skip: t('Skip to document'), close: t('Close document navigation'),
          readme: t('Extract this folder and open index.html in a browser. To publish it, upload the complete folder to a static website host. Keep the pages, scripts and assets together.'),
        })
      } : undefined)
      if (publish) return await notes.publishReadingSite(bytes, { ...publish, source: bundle.root, title: bundleSummary(bundle.notes.find(note => note.path === bundle.root)!).title }, () => opening.run!.verify(controller.signal), controller.signal)
      if (mounted.current && !controller.signal.aborted) { downloadPackage(bytes, bundleSummary(bundle.notes.find(note => note.path === bundle.root)!).title, reading ? 'site' : 'bundle'); setComplete(true) }
    } catch (error) { if (publish) throw error; if (mounted.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (mounted.current) { setBusy(false); setPublishing(false) } }
  }
  return <dialog ref={dialog} className={`${css.locationDialog} ${css.transferDialog} ${publicationCss.dialog}`} aria-label={t('Export document')} onCancel={event => { if (publishing) event.preventDefault(); else close() }}>
    <header><strong>{t(reading ? 'Export reading website' : 'Export linked documents')}</strong><button disabled={publishing} aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <p className={css.help}>{t(reading ? 'Share a collection with navigation, full-text search and local media. Extract the ZIP and open index.html; Rove and a server are not required.' : 'Include this document, recursively linked notes and local attachments. Import the bundle in another workspace to keep their links working.')}</p>
    <p className={css.help}>{t('This document uses the captured edit; linked notes use their saved versions. Remote media, raw HTML paths and opaque module references are not collected.')}</p>
    {bundle && <BundleContents bundle={bundle} t={t} attachmentCount={site?.assets.size ?? bundle.assets.size} />}
    {site && <ul className={css.help}>{site.warnings.map(key => <li key={key}>{t(key as MessageKey, {} as never)}</li>)}</ul>}
    {reading && <details open={sharing} onToggle={event => { if (event.currentTarget === event.target) setSharing(event.currentTarget.open) }}><summary>{t('Publish reading link')}</summary>
      {sharing && <PublicationControls notes={notes} t={t} source={bundle?.root} initial={publication} disabled={busy || !site} publish={async input => {
        const value = await submit(input); if (!value) throw new Error('Prepare the document export first.'); return value
      }} />}
    </details>}
    {busy && <p role="status">{t('Preparing document…')}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {complete && <p role="status">{t('The document package is ready. Your original document is unchanged.')}</p>}
    <footer><button disabled={busy} onClick={back}>{t('Other export formats')}</button><button disabled={publishing} onClick={() => busy ? pending.current?.abort() : close()}>{t(busy ? 'Cancel export' : 'Cancel')}</button><button disabled={busy || !bundle || reading && !site} onClick={() => void submit()}>{t(reading ? 'Download reading website' : 'Download bundle')}</button></footer>
  </dialog>
}
