import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { closeHistory } from 'prosemirror-history'
import { BasicTextStyleButton, blockTypeSelectItems, FormattingToolbar, getFormattingToolbarItems, useComponentsContext, useEditorState } from '@blocknote/react'
import type { Translate } from '@rove/runtime/i18n'
import type { DocumentEditor } from './document-blocks.js'
import type { DocumentSession } from './documents.js'
import { WebImageInput } from './web-image.js'
import { ImageCropPanel } from './image-crop.js'
import { validateImageFile } from './markdown-image-edit.js'
import { DocumentImageActions, DocumentSurface } from './document-context.js'
import { blockImageTarget, changedImage, changedImageCell, type ImageBlock, type NativeImageTarget } from './document-image-target.js'
import css from './document.module.css'

export type { ImageBlock } from './document-image-target.js'
export const CalloutIcon = (props: ComponentProps<'svg'>) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" {...props}><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M8 10v6m0-9v1m5 2h5m-5 5h5" /></svg>

/** Keep the existing image form at editor scope: private upload locks can remount
 * inline React node views, but must not discard a candidate or its retry state. */
export function DocumentImages({ editor, notes, t, children }: { editor: DocumentEditor; notes: DocumentSession; t: Translate; children: ReactNode }) {
  const [image, setImage] = useState<{ editor: DocumentEditor; target: NativeImageTarget; original: boolean }>()
  const open = useCallback((target: NativeImageTarget, original: boolean) => setImage({ editor, target, original }), [editor])
  return <DocumentImageActions.Provider value={open}>
    {children}
    {image?.editor === editor && <DocumentImageDialog editor={editor} notes={notes} t={t} target={image.target} original={image.original}
      close={() => { setImage(undefined); requestAnimationFrame(() => { if (editor.domElement?.isConnected) editor.focus() }) }} />}
  </DocumentImageActions.Provider>
}

export function DocumentFormatting({ editor, t, askAgent, extensions }: { editor: DocumentEditor; t: Translate; askAgent?(): void; extensions?: () => void }) {
  const Components = useComponentsContext()!
  const imageAction = useContext(DocumentImageActions)
  const block = useEditorState({ editor, selector: () => {
    const blocks = editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block]
    return blocks.length === 1 && blocks[0]?.type === 'image' ? blocks[0] : undefined
  } })
  const types = [...blockTypeSelectItems(editor), { name: t('Callout'), type: 'callout', icon: CalloutIcon }]
  const selectedText = useEditorState({ editor, selector: () => {
    const { doc, selection } = editor.prosemirrorState
    return !selection.empty && !!doc.textBetween(selection.from, selection.to).trim()
  } })
  const items = getFormattingToolbarItems(types).filter(item => !block || !['fileCaptionButton', 'fileRenameButton', 'fileDownloadButton'].includes(String(item.key)))
  return <FormattingToolbar>
    {block && imageAction && <>
      <Components.FormattingToolbar.Button className="bn-button" label={t('Image details')} mainTooltip={t('Image details')} onClick={() => imageAction(blockImageTarget(editor, structuredClone(block)), false)}>{t('Image details')}</Components.FormattingToolbar.Button>
      <Components.FormattingToolbar.Button className="bn-button" label={t('View original image')} mainTooltip={t('View original image')} onClick={() => imageAction(blockImageTarget(editor, structuredClone(block)), true)}>{t('Original')}</Components.FormattingToolbar.Button>
    </>}
    {items}<BasicTextStyleButton basicTextStyle="code" />
    {selectedText && askAgent && <Components.FormattingToolbar.Button className="bn-button" label={t('Ask Agent about selection')} mainTooltip={t('Ask Agent about selection')} onClick={askAgent}>{t('Ask Agent')}</Components.FormattingToolbar.Button>}
    {selectedText && extensions && <Components.FormattingToolbar.Button className="bn-button" label={t('Selection extensions')} mainTooltip={t('Selection extensions')} onClick={extensions}>{t('Extensions')}</Components.FormattingToolbar.Button>}
  </FormattingToolbar>
}

export function DocumentImageDialog({ editor, notes, t, snapshot, target: supplied, original, close }: { editor: DocumentEditor; notes: DocumentSession; t: Translate; original: boolean; close(): void } & ({ snapshot: ImageBlock; target?: never } | { target: NativeImageTarget; snapshot?: never })) {
  const surface = useContext(DocumentSurface)
  const target = useMemo(() => supplied ?? blockImageTarget(editor, snapshot!), [editor, supplied, snapshot]), initial = target.initial
  const dialog = useRef<HTMLDialogElement>(null), live = useRef(false)
  const [alt, setAlt] = useState(initial.alt), [caption, setCaption] = useState(initial.caption), [name, setName] = useState(initial.name)
  const [width, setWidth] = useState(initial.width?.toString() ?? ''), [height, setHeight] = useState(initial.height?.toString() ?? ''), [file, setFile] = useState<File>()
  const remote = /^https?:\/\//i.test(initial.url), [sourceOpen, setSourceOpen] = useState(remote)
  const [preview, setPreview] = useState(''), [size, setSize] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [cropping, setCropping] = useState(false)
  const cropHeight = useRef<string | undefined>(undefined)
  const croppedOriginal = useRef(false)
  const upload = useRef<HTMLInputElement>(null)
  useEffect(() => { live.current = true; dialog.current?.showModal(); return () => { live.current = false } }, [])
  useEffect(() => {
    if (file) { const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url) }
    let live = true
    setPreview('')
    if (!initial.url || remote && !original) return
    void notes.resolveFileUrl(initial.url).then(value => { if (live) setPreview(value) }).catch(() => { if (live) setError(t('The image could not be loaded.')) })
    return () => { live = false }
  }, [notes, initial.url, remote, original, file, t])
  const restoreCropHeight = () => { if (cropHeight.current !== undefined) setHeight(cropHeight.current); cropHeight.current = undefined }
  const replace = (candidate: File, cropped = false) => {
    try {
      validateImageFile(candidate)
      if (cropped) { if (!file) croppedOriginal.current = true; cropHeight.current ??= height; setHeight('') }
      else { croppedOriginal.current = false; restoreCropHeight(); setName(candidate.name) }
      setFile(candidate); setSourceOpen(false); setError('')
    }
    catch (failure) { setError(t(failure instanceof Error && failure.message === 'Choose an attachment up to 256 MiB.' ? 'Choose an attachment up to 256 MiB.' : 'Choose an image file.')) }
  }
  const apply = async () => {
    if (busy) return
    const unchanged = (ownedUpload = false) => live.current && (ownedUpload || editor.isEditable) && !!editor.domElement?.isConnected && target.matches()
    const changed = target.inserting ? changedImageCell : changedImage
    if (!surface || !unchanged()) { setError(t(changed)); return }
    if (target.inserting && !file) { setError(t('Choose an image file.')); return }
    const pixels = width.trim() ? Number(width) : undefined
    if (pixels !== undefined && (!Number.isFinite(pixels) || pixels < (target.kind === 'inline' ? 1 : 32) || pixels > 8000)) { setError(t(target.kind === 'inline' ? 'Choose image dimensions between 1 and 8000 pixels.' : 'Choose an image width between 32 and 8000 pixels.')); return }
    const rows = target.kind === 'inline' && height.trim() ? Number(height) : undefined
    if (rows !== undefined && (!Number.isFinite(rows) || rows < 1 || rows > 8000)) { setError(t('Choose image dimensions between 1 and 8000 pixels.')); return }
    setBusy(true); setError('')
    try {
      const commit = (url: string, ownedUpload = false) => {
        // The private composer is deliberately disabled during its own upload.
        // The original upload owner checks current lineage and pane permission
        // immediately before this callback; retain the exact live block guard.
        if (!unchanged(ownedUpload)) throw new Error(changed)
        editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
        target.update({ alt, caption, name, url, width: pixels, height: rows })
        editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
      }
      // The existing upload owner invokes this callback before graceful teardown
      // releases the editor, so Apply remains one committed, undoable change.
      if (file) await notes.uploadFile(file, { id: surface.documentId, epoch: surface.epoch,
        ...(surface.mode === 'review' ? { commentSlot: surface.slot } : {}) }, url => commit(url, surface.mode === 'review'))
      else commit(initial.url)
      if (live.current) close()
    } catch (failure) { if (live.current) setError(t(failure instanceof Error && failure.message === changed ? changed : 'The image could not be uploaded. Try again.')) }
    finally { if (live.current) setBusy(false) }
  }
  const source = <>
    <input ref={upload} hidden type="file" accept="image/*" onChange={event => { const file = event.target.files?.[0]; if (file) void replace(file); event.target.value = '' }} />
    <details open={sourceOpen} onToggle={event => setSourceOpen(event.currentTarget.open)}><summary>{t('Image URL')}</summary><WebImageInput notes={notes} t={t} disabled={busy} select={replace} initialHref={remote ? initial.url : ''} /></details>
  </>
  const title = cropping ? 'Crop image' : original ? 'Original image' : target.inserting ? 'Insert image' : 'Image details'
  return <dialog ref={dialog} className={original ? css.originalDialog : css.imageDialog} aria-label={t(title)}
    onKeyDown={event => event.stopPropagation()}
    onCancel={event => { if (cropping) { event.preventDefault(); setCropping(false) } else if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t(title)}</strong><button type="button" disabled={busy} aria-label={t('Close image panel')} onClick={close}>×</button></header>
    {cropping ? <ImageCropPanel src={preview} name={file?.name || initial.name} t={t} cancel={() => setCropping(false)} select={file => {
      replace(file, true); setCropping(false)
    }} /> : original ? <><img src={preview || undefined} alt={initial.alt} onLoad={event => setSize(event.currentTarget.naturalWidth + ' × ' + event.currentTarget.naturalHeight)} /><p className={css.help}>{size && t('Original dimensions: {size} pixels', { size })}</p></> : <form onSubmit={event => { event.preventDefault(); void apply() }}>
      {preview && <img className={css.imagePreview} src={preview} alt={alt} />}
      {preview && <div className={css.imageChoices}><button type="button" disabled={busy} onClick={() => { setCropping(true); setError('') }}>{t('Crop image')}</button></div>}
      {target.inserting && <>
        <div className={css.imageChoices}>
          <button type="button" disabled={busy} onClick={() => upload.current?.click()}>{t('Choose image')}</button>
          {file && <button type="button" disabled={busy} onClick={() => { setFile(undefined); setName(''); croppedOriginal.current = false; restoreCropHeight(); setError('') }}>{t('Clear selected image')}</button>}
        </div>{source}
      </>}
      <label>{t('Alternative text')}<input autoFocus disabled={busy} value={alt} maxLength={2000} onChange={event => setAlt(event.target.value)} /></label>
      <p className={css.help}>{t('Describe what the image communicates. Leave blank for a decorative image.')}</p>
      <label>{t('Image caption')}<textarea disabled={busy} rows={2} value={caption} maxLength={5000} onChange={event => setCaption(event.target.value)} /></label>
      <div className={css.imageFields} data-inline={target.kind === 'inline'}>
        {target.kind === 'block' && <label>{t('Display name')}<input disabled={busy} value={name} maxLength={200} onChange={event => setName(event.target.value)} /></label>}
        <label>{t('Image width')}<input disabled={busy} type="number" min={target.kind === 'inline' ? 1 : 32} max={8000} placeholder={t('Automatic')} value={width} onChange={event => setWidth(event.target.value)} /></label>
        {target.kind === 'inline' && <label>{t('Image height')}<input disabled={busy} type="number" min={target.kind === 'inline' ? 1 : 32} max={8000} placeholder={t('Automatic')} value={height} onChange={event => { cropHeight.current = undefined; setHeight(event.target.value) }} /></label>}
      </div>
      {target.kind === 'inline' && <p className={css.help}>{t(target.inserting ? 'The image is added at the end of this cell. Leave dimensions blank for its original proportions.' : 'Only this image occurrence changes. Leave dimensions blank for its original proportions.')}</p>}
      {!target.inserting && source}
      <footer>{target.inserting ? <button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button> : <button type="button" disabled={busy} onClick={() => upload.current?.click()}>{t('Replace image')}</button>}
        {file && !target.inserting && <button type="button" disabled={busy} onClick={() => { setFile(undefined); if (!croppedOriginal.current) setName(initial.name); croppedOriginal.current = false; restoreCropHeight(); setError('') }}>{t('Keep current image')}</button>}
        {target.kind === 'inline' && <button type="button" disabled={busy} onClick={() => { cropHeight.current = undefined; setWidth(''); setHeight('') }}>{t('Reset image size')}</button>}
        <button type="submit" disabled={busy || target.inserting && !file}>{busy ? t('Uploading…') : t(target.inserting ? 'Insert image' : 'Apply image details')}</button></footer>
    </form>}
    {error && <p role="alert">{error}</p>}
  </dialog>
}

