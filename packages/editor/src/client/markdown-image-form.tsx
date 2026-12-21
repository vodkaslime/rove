import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import { validateImageFile, type MarkdownImageTarget, type MarkdownImageValue } from './markdown-image-edit.js'
import css from './editor.module.css'
import { WebImageInput } from './web-image.js'
import { ImageCropPanel } from './image-crop.js'

/** Primary and private owners supply their existing guarded source transaction. */
export function MarkdownImageForm({ editor, target, t, close, apply }: {
  editor: EditorController; target: MarkdownImageTarget; t: Translate; close(): void;
  apply(value: MarkdownImageValue, file?: File): void | Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null), live = useRef(false), { resource } = target
  const [alt, setAlt] = useState(resource.alt), [caption, setCaption] = useState(resource.title ?? '')
  const [width, setWidth] = useState(resource.width?.toString() ?? ''), [height, setHeight] = useState(resource.height?.toString() ?? '')
  const [url, setUrl] = useState(''), [size, setSize] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null), [replacement, setReplacement] = useState<File>(), [preview, setPreview] = useState('')
  const [sourceOpen, setSourceOpen] = useState(!!resource.remote)
  const [cropping, setCropping] = useState(false)
  const cropHeight = useRef<string | undefined>(undefined)
  useEffect(() => {
    setSize('')
    if (!replacement) { setPreview(''); return }
    const url = URL.createObjectURL(replacement); setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [replacement])
  useEffect(() => {
    live.current = true; dialog.current?.showModal()
    const lease = resource.remote ? undefined : editor.acquireResource(resource.path)
    void lease?.url.then(url => { if (live.current) setUrl(url) }, () => {})
    return () => { live.current = false; lease?.release() }
  }, [editor, resource.path, resource.remote])
  const dismiss = () => { dialog.current?.close(); close() }
  const restoreCropHeight = () => { if (cropHeight.current !== undefined) setHeight(cropHeight.current); cropHeight.current = undefined }
  const replace = (file: File, cropped = false) => {
    try {
      validateImageFile(file)
      if (cropped) { cropHeight.current ??= height; setHeight('') } else restoreCropHeight()
      setReplacement(file); setError('')
    } catch (error) { setError(error instanceof Error ? error.message : String(error)) }
  }
  const submit = async () => {
    if (busy) return
    setBusy(true); setError('')
    try { await apply({ alt, title: caption, width: width.trim() ? Number(width) : undefined, height: height.trim() ? Number(height) : undefined }, replacement); if (live.current) dismiss() }
    catch (error) { if (live.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (live.current) setBusy(false) }
  }
  return <dialog ref={dialog} className={`${css.fileDestination} ${css.linkDialog} ${css.imageDetails}`} aria-label={t(cropping ? 'Crop image' : 'Image details')}
    onCancel={event => { event.preventDefault(); if (cropping) setCropping(false); else if (!busy) dismiss() }}>
    <header><strong>{t(cropping ? 'Crop image' : 'Image details')}</strong><button type="button" disabled={busy} aria-label={t('Close image panel')} onClick={dismiss}>×</button></header>
    {cropping ? <ImageCropPanel src={preview || url} name={replacement?.name || resource.name} t={t} cancel={() => setCropping(false)} select={file => {
      replace(file, true); setCropping(false)
    }} /> : <>
    {(preview || url) && <img className={css.imagePreview} src={preview || url} alt={alt} onLoad={event => setSize(event.currentTarget.naturalWidth + ' × ' + event.currentTarget.naturalHeight)} />}
    {size && <p className={css.help}>{t('Original dimensions: {size} pixels', { size })}</p>}
    <div className={css.imageSource}>
      <button type="button" disabled={busy} onClick={() => picker.current?.click()}>{t('Replace image')}</button>
      {(preview || url) && <button type="button" disabled={busy} onClick={() => { setCropping(true); setError('') }}>{t('Crop image')}</button>}
      {replacement && <><span>{replacement.name}</span><button type="button" disabled={busy} onClick={() => { setReplacement(undefined); restoreCropHeight(); setError('') }}>{t('Keep current image')}</button></>}
    </div>
    {editor.documents && <details open={sourceOpen} onToggle={event => setSourceOpen(event.currentTarget.open)}><summary>{t('Image URL')}</summary>
      {resource.remote && <p className={css.help}>{t('Download this image to keep a local copy. The original link stays unchanged until you apply.')}</p>}
      <WebImageInput notes={editor.documents} t={t} disabled={busy} initialHref={resource.remote ? resource.href : ''} select={file => { replace(file); setSourceOpen(false) }} /></details>}
    <input ref={picker} type="file" hidden accept="image/*" aria-label={t('Replacement image file')} onChange={event => {
      const file = event.target.files?.[0]; event.target.value = ''
      if (!file || busy) return
      replace(file)
    }} />
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      <label>{t('Alternative text')}<textarea autoFocus rows={2} disabled={busy} maxLength={5000} value={alt} onChange={event => setAlt(event.target.value)} /></label>
      <p className={css.help}>{t('Describe what the image communicates. Leave blank for a decorative image.')}</p>
      <label>{t('Image caption')}<textarea rows={2} disabled={busy} maxLength={5000} value={caption} onChange={event => setCaption(event.target.value)} /></label>
      <div className={css.imageDimensions}>
        <label>{t('Image width')}<input disabled={busy} type="number" min={1} max={4096} step={1} placeholder={t('Automatic')} value={width} onChange={event => setWidth(event.target.value)} /></label>
        <label>{t('Image height')}<input disabled={busy} type="number" min={1} max={4096} step={1} placeholder={t('Automatic')} value={height} onChange={event => { cropHeight.current = undefined; setHeight(event.target.value) }} /></label>
      </div>
      <p className={css.help}>{t('Only this image occurrence changes. Leave dimensions blank for its original proportions.')}</p>
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
      <footer><button type="button" disabled={busy} onClick={() => { cropHeight.current = undefined; setWidth(''); setHeight('') }}>{t('Reset image size')}</button>
        <button type="button" disabled={busy} onClick={dismiss}>{t('Cancel')}</button><button type="submit" disabled={busy}>{t('Apply image details')}</button></footer>
    </form></>}
  </dialog>
}
