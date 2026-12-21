import { useEffect, useRef, useState } from 'react'
import ReactCrop, { centerCrop, makeAspectCrop, type PercentCrop } from 'react-image-crop'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { cropFileName, cropPixels, editCrop, validateCropSize, type ImageSize, type CropRegion } from '../shared/image-crop.js'
import css from './image-crop.module.css'

const full: PercentCrop = { unit: '%', x: 0, y: 0, width: 100, height: 100 }

/** Produces only a temporary candidate. The caller retains the original image
 * target, attachment upload, source transaction, undo and recovery owners. */
export function ImageCropPanel({ src, name, t, cancel, select }: {
  src: string; name: string; t: Translate; cancel(): void; select(file: File): void
}) {
  const image = useRef<HTMLImageElement>(null), ratioInput = useRef<HTMLSelectElement>(null), live = useRef(false)
  const [size, setSize] = useState<ImageSize>(), [crop, setCrop] = useState<PercentCrop>(full), [ratio, setRatio] = useState('free')
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  useEffect(() => { if (size) ratioInput.current?.focus() }, [size])
  const aspect = ratio === 'original' && size ? size.width / size.height : ratio === 'free' ? undefined : Number(ratio)
  let pixels: CropRegion | undefined, invalid = ''
  if (size) try { pixels = cropPixels(crop, size); validateCropSize(pixels) } catch (failure) { invalid = (failure as Error).message }
  const chooseRatio = (ratio: string) => {
    setRatio(ratio); setError('')
    if (!size || ratio === 'free') return
    const aspect = ratio === 'original' ? size.width / size.height : Number(ratio)
    setCrop(centerCrop(makeAspectCrop({ unit: '%', width: 100 }, aspect, size.width, size.height), size.width, size.height))
  }
  const apply = async () => {
    const source = image.current
    if (busy || !pixels || invalid || !source?.complete || !source.naturalWidth) return
    setBusy(true); setError('')
    const canvas = document.createElement('canvas')
    try {
      canvas.width = pixels.width; canvas.height = pixels.height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas unavailable')
      context.drawImage(source, pixels.x, pixels.y, pixels.width, pixels.height, 0, 0, pixels.width, pixels.height)
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Image encoding failed')), 'image/png'))
      if (live.current) select(new File([blob], cropFileName(name), { type: 'image/png' }))
    } catch { if (live.current) setError('The image could not be cropped. Try another image or select it again.') }
    finally { canvas.width = canvas.height = 0; if (live.current) setBusy(false) }
  }
  return <section className={css.panel} aria-label={t('Image crop controls')}>
    <p className={css.hint}>{t('Cropping creates a still PNG. The original file stays unchanged.')}</p>
    <div className={css.tools}>
      <label>{t('Crop ratio')}<select ref={ratioInput} value={ratio} disabled={!size || busy} onChange={event => chooseRatio(event.target.value)}>
        <option value="free">{t('Free crop')}</option><option value="original">{t('Original ratio')}</option>
        <option value="1">{t('Square crop')}</option><option value={String(4 / 3)}>4:3</option><option value={String(16 / 9)}>16:9</option><option value={String(3 / 4)}>3:4</option>
      </select></label>
      <button type="button" disabled={!size || busy} onClick={() => { setRatio('free'); setCrop(full); setError('') }}>{t('Reset crop')}</button>
    </div>
    <div className={css.preview}>
      <ReactCrop className={css.cropper} crop={crop} aspect={aspect} keepSelection ruleOfThirds disabled={!size || busy}
        onChange={(_, crop) => { setCrop(crop); setError('') }} ariaLabels={{ cropArea: t('Move crop area'), nwDragHandle: t('Resize crop from top left'), nDragHandle: t('Resize crop from top'),
          neDragHandle: t('Resize crop from top right'), eDragHandle: t('Resize crop from right'), seDragHandle: t('Resize crop from bottom right'),
          sDragHandle: t('Resize crop from bottom'), swDragHandle: t('Resize crop from bottom left'), wDragHandle: t('Resize crop from left') }}>
        <img ref={image} src={src} alt={t('Image to crop')} draggable={false}
          onLoad={event => setSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
          onError={() => { setSize(undefined); setError('The image could not be loaded.') }} />
      </ReactCrop>
    </div>
    {pixels && <p role="status" className={css.hint}>{t('Crop dimensions: {size} pixels', { size: pixels.width + ' × ' + pixels.height })}</p>}
    {pixels && <details><summary>{t('Precise crop')}</summary><div className={css.coordinates}>
      {(['x', 'y', 'width', 'height'] as const).map(field => <label key={field}>{t(({ x: 'Crop left', y: 'Crop top', width: 'Crop width', height: 'Crop height' } as const)[field])}
        <input type="number" min={field === 'x' || field === 'y' ? 0 : 1} max={field === 'x' || field === 'width' ? size!.width : size!.height}
          step={1} value={pixels[field]} disabled={busy} onChange={event => { setCrop({ ...editCrop(crop, size!, field, event.target.valueAsNumber, aspect), unit: '%' }); setError('') }} />
      </label>)}
    </div></details>}
    {(error || invalid) && <p role="alert">{t((error || invalid) as MessageKey, {} as never)}</p>}
    <footer><button type="button" onClick={cancel}>{t('Cancel crop')}</button>
      <button type="button" disabled={busy || !pixels || !!invalid} onClick={() => void apply()}>{t(busy ? 'Preparing crop…' : 'Use crop')}</button></footer>
  </section>
}
