import { useContext, useEffect, useRef, useState } from 'react'
import { createReactBlockSpec } from '@blocknote/react'
import { fileConfig } from '../shared/document-schema.js'
import { defaultBlockSpecs, type BlockNoteEditor } from '@blocknote/core'
import { FilePanelExtension } from '@blocknote/core/extensions'
import { DocumentMedia, DocumentTranslation } from './document-context.js'
import { attachmentMediaType, documentAsset } from '../shared/media.js'
import css from './document.module.css'
import { useDocumentResourceRevision } from './document-resource-hook.js'
import { InlinePdf } from './inline-pdf.js'

type DocumentEditor = BlockNoteEditor<any, any, any>

interface AttachmentBlock { id: string; type: 'audio' | 'video' | 'file'; props: { url: string; name: string; caption: string; showPreview?: boolean; previewWidth?: number } }

function isPdf(url: string, name: string) {
  try { return documentAsset(url)?.mediaType === 'application/pdf' || /\.pdf$/i.test(name) } catch { return /\.pdf$/i.test(name) }
}

function Attachment({ block, editor }: { block: AttachmentBlock; editor: DocumentEditor }) {
  const t = useContext(DocumentTranslation), context = useContext(DocumentMedia)
  const [resource, setResource] = useState<{ source: string; url: string }>(), [error, setError] = useState(false), [actionError, setActionError] = useState('')
  const [attempt, setAttempt] = useState(0), [details, setDetails] = useState<AttachmentBlock>()
  const revision = useDocumentResourceRevision(context?.notes, block.props.url)
  const host = useRef<HTMLElement>(null), [visible, setVisible] = useState(false)
  const player = useRef<HTMLMediaElement>(null)
  const [videoRatio, setVideoRatio] = useState<number>()
  const [playing, setPlaying] = useState(false), wanted = visible || playing
  const url = resource?.source === block.props.url ? resource.url : undefined
  useEffect(() => { setPlaying(false) }, [block.props.url, block.props.showPreview])
  useEffect(() => { setVideoRatio(undefined) }, [block.props.url])
  // Keep media geometry while offscreen, but unload the decoder with its lease.
  useEffect(() => { if (!url) player.current?.load() }, [url])
  useEffect(() => {
    const observer = new IntersectionObserver(entries => setVisible(entries.some(entry => entry.isIntersecting)), { rootMargin: '200px' })
    if (host.current) observer.observe(host.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!context || !block.props.url || !wanted) { setResource(undefined); return }
    let live = true
    setError(false); setResource(undefined)
    const resource = context.notes.acquireFileUrl(block.props.url, attempt > 0)
    void resource.url.then(url => { if (live) setResource({ source: block.props.url, url }) }).catch(() => { if (live) setError(true) })
    return () => { live = false; resource.release() }
  }, [context?.notes, block.props.url, wanted, attempt, revision])
  const preview = () => {
    setActionError('')
    try {
      const asset = documentAsset(block.props.url)
      if (!asset || !context?.preview) throw new Error('Attachment preview is unavailable.')
      context.preview(asset.path)
    } catch { setActionError(t('The attachment preview could not be opened.')) }
  }
  const fileName = block.props.name || t('Attachment')
  const pdf = block.type === 'file' && /^(rove-asset:|rove-file:)/.test(block.props.url) && isPdf(block.props.url, block.props.name)
  const inlinePdf = pdf && context && block.props.showPreview !== false
  return <figure ref={host} className={css.attachment} contentEditable={false} data-document-attachment={block.type}>
    {!block.props.url ? <button className={css.attachmentPlaceholder} disabled={!editor.isEditable} onClick={() => editor.getExtension(FilePanelExtension)?.showMenu(block.id)}>{t(block.type === 'audio' ? 'Add audio' : block.type === 'video' ? 'Add video' : 'Add file')}</button> : <>
      <div className={css.attachmentHeading}>
        {block.type === 'file' && block.props.url.startsWith('rove-asset:') && context?.preview ? <button className={css.attachmentName} onClick={preview} title={fileName}>{fileName}</button> : <span className={css.attachmentName} title={fileName}>{fileName}</span>}
        <button disabled={!editor.isEditable} aria-label={t('Attachment details')} onClick={() => setDetails(structuredClone(block))}>···</button>
      </div>
      {inlinePdf && context && <InlinePdf notes={context.notes} url={block.props.url} name={fileName} t={t} />}
      {!error && block.props.showPreview !== false && (block.type === 'audio' ? <audio key={block.props.url} ref={node => { player.current = node }} controls preload="metadata" src={url} aria-label={fileName} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => { if (url) { setPlaying(false); setError(true) } }} />
        : block.type === 'video' ? <video key={block.props.url} ref={node => { player.current = node }} controls playsInline preload="metadata" src={url} aria-label={fileName} style={{ width: block.props.previewWidth || undefined, aspectRatio: videoRatio || '16 / 9' }}
          onLoadedMetadata={event => { const video = event.currentTarget; if (video.videoWidth && video.videoHeight) setVideoRatio(video.videoWidth / video.videoHeight) }}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => { if (url) { setPlaying(false); setError(true) } }} /> : null)}
      {error && !inlinePdf && <p className={css.attachmentError} role="alert">{t('This attachment could not be loaded or its format is not supported.')} <button onClick={() => setAttempt(value => value + 1)}>{t('Retry attachment')}</button></p>}
      <div className={css.attachmentActions}>
        {!url && !error && visible && !inlinePdf && <span role="status">{t('Loading attachment…')}</span>}
        {block.type === 'file' && block.props.url.startsWith('rove-asset:') && context?.preview && <button onClick={preview}>{t('Preview attachment')}</button>}
        {url && <a href={url} download={fileName}>{t('Save attachment copy')}</a>}
      </div>
      {block.props.caption && <figcaption>{block.props.caption}</figcaption>}
      {actionError && <p role="alert" className={css.attachmentError}>{actionError}</p>}
    </>}
    {details && <AttachmentDetails editor={editor} snapshot={details} close={() => { setDetails(undefined); requestAnimationFrame(() => editor.domElement?.isConnected && editor.focus()) }} />}
  </figure>
}

function AttachmentDetails({ editor, snapshot, close }: { editor: DocumentEditor; snapshot: AttachmentBlock; close(): void }) {
  const t = useContext(DocumentTranslation), dialog = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(snapshot.props.name), [caption, setCaption] = useState(snapshot.props.caption), [url, setUrl] = useState(snapshot.props.url)
  const [width, setWidth] = useState(snapshot.props.previewWidth?.toString() ?? ''), [show, setShow] = useState(snapshot.props.showPreview !== false)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { dialog.current?.showModal() }, [])
  const replace = async (file: File) => {
    if (snapshot.type !== 'file' && !attachmentMediaType(file.name, file.type).startsWith(snapshot.type + '/')) { setError(t('Choose a file of the same media type.')); return }
    setBusy(true); setError('')
    try {
      const next = await editor.uploadFile!(file)
      if (typeof next !== 'string') throw new Error('Invalid attachment result.')
      setUrl(next); setName(file.name)
    } catch { setError(t('The attachment could not be uploaded. Select the file again.')) }
    finally { setBusy(false) }
  }
  const apply = () => {
    const current = editor.getBlock(snapshot.id)
    if (!editor.isEditable || !current || JSON.stringify(current) !== JSON.stringify(snapshot)) { setError(t('The attachment changed. Close this panel and open it again.')); return }
    const pixels = width.trim() ? Number(width) : undefined
    if (pixels !== undefined && (!Number.isFinite(pixels) || pixels < 32 || pixels > 8000)) { setError(t('Choose a media width between 32 and 8000 pixels.')); return }
    editor.updateBlock(snapshot.id, { props: { name, caption, url, showPreview: show, ...(snapshot.type === 'video' ? { previewWidth: pixels } : {}) } })
    close()
  }
  return <dialog ref={dialog} className={css.imageDialog} aria-label={t('Attachment details')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Attachment details')}</strong><button disabled={busy} aria-label={t('Close attachment details')} onClick={close}>×</button></header>
    <form onSubmit={event => { event.preventDefault(); apply() }}>
      <label>{t('Display name')}<input autoFocus value={name} maxLength={200} onChange={event => setName(event.target.value)} /></label>
      <label>{t('Attachment caption')}<textarea rows={2} value={caption} maxLength={5000} onChange={event => setCaption(event.target.value)} /></label>
      {snapshot.type !== 'file' && <label className={css.attachmentCheck}><input type="checkbox" checked={show} onChange={event => setShow(event.target.checked)} />{t('Show media player')}</label>}
      {snapshot.type === 'file' && (isPdf(url, name)) && <label className={css.attachmentCheck}><input type="checkbox" checked={show} onChange={event => setShow(event.target.checked)} />{t('Show PDF preview')}</label>}
      {snapshot.type === 'video' && <label>{t('Media width')}<input type="number" min={32} max={8000} placeholder={t('Automatic')} value={width} onChange={event => setWidth(event.target.value)} /></label>}
      <input ref={input} hidden type="file" accept={snapshot.type === 'file' ? undefined : snapshot.type + '/*'} onChange={event => { const file = event.target.files?.[0]; if (file) void replace(file); event.target.value = '' }} />
      <footer><button type="button" disabled={busy} onClick={() => input.current?.click()}>{t('Replace attachment')}</button><button type="submit" disabled={busy}>{busy ? t('Uploading…') : t('Apply attachment details')}</button></footer>
    </form>
    {error && <p role="alert">{error}</p>}
  </dialog>
}

// Retain the upstream schema, import/export rules, file acceptance and insertion
// semantics. Presentation adds owned loading/error handling and local actions.
export function documentMediaSpecs() {
  const audio = createReactBlockSpec(defaultBlockSpecs.audio.config, { meta: defaultBlockSpecs.audio.implementation.meta, parse: defaultBlockSpecs.audio.implementation.parse, runsBefore: ['file'],
    render: props => <Attachment block={props.block} editor={props.editor as DocumentEditor} /> })()
  const video = createReactBlockSpec(defaultBlockSpecs.video.config, { meta: defaultBlockSpecs.video.implementation.meta, parse: defaultBlockSpecs.video.implementation.parse, runsBefore: ['file'],
    render: props => <Attachment block={props.block} editor={props.editor as DocumentEditor} /> })()
  const file = createReactBlockSpec(fileConfig, { meta: defaultBlockSpecs.file.implementation.meta, parse: defaultBlockSpecs.file.implementation.parse,
    render: props => <Attachment block={props.block} editor={props.editor as DocumentEditor} /> })()
  // External serialization keeps the upstream non-React implementation and does
  // not serialize presentation controls or transient object URLs into HTML.
  return { audio: { ...audio, implementation: { ...audio.implementation, toExternalHTML: defaultBlockSpecs.audio.implementation.toExternalHTML } },
    video: { ...video, implementation: { ...video.implementation, toExternalHTML: defaultBlockSpecs.video.implementation.toExternalHTML } },
    file: { ...file, implementation: { ...file.implementation, toExternalHTML: defaultBlockSpecs.file.implementation.toExternalHTML } } }
}
