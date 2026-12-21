export interface CropRegion { x: number; y: number; width: number; height: number }
export interface ImageSize { width: number; height: number }
const bound = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/** Percentages belong to the displayed selection; output uses original pixels,
 * independent of pane size, browser zoom and device pixel ratio. */
export function cropPixels(crop: CropRegion, image: ImageSize): CropRegion {
  if (![crop.x, crop.y, crop.width, crop.height, image.width, image.height].every(Number.isFinite)
    || image.width < 1 || image.height < 1 || crop.width <= 0 || crop.height <= 0)
    throw new Error('Select an area of the image to crop.')
  const x = bound(Math.round(crop.x * image.width / 100), 0, image.width - 1)
  const y = bound(Math.round(crop.y * image.height / 100), 0, image.height - 1)
  return { x, y, width: bound(Math.round(crop.width * image.width / 100), 1, image.width - x),
    height: bound(Math.round(crop.height * image.height / 100), 1, image.height - y) }
}

export function editCrop(crop: CropRegion, image: ImageSize, field: keyof CropRegion, value: number, aspect?: number): CropRegion {
  const next = cropPixels(crop, image)
  if (!Number.isFinite(value)) return crop
  value = Math.round(value)
  if (field === 'x' || field === 'y') next[field] = bound(value, 0, field === 'x' ? image.width - next.width : image.height - next.height)
  else {
    next[field] = bound(value, 1, image[field])
    if (aspect && Number.isFinite(aspect) && aspect > 0) {
      if (field === 'width') { next.width = Math.min(next.width, image.height * aspect); next.height = Math.max(1, Math.round(next.width / aspect)) }
      else { next.height = Math.min(next.height, image.width / aspect); next.width = Math.max(1, Math.round(next.height * aspect)) }
    }
    next.x = Math.min(next.x, image.width - next.width); next.y = Math.min(next.y, image.height - next.height)
  }
  return { x: next.x / image.width * 100, y: next.y / image.height * 100,
    width: next.width / image.width * 100, height: next.height / image.height * 100 }
}

export function validateCropSize(size: ImageSize) {
  if (size.width > 8192 || size.height > 8192 || size.width * size.height > 32_000_000)
    throw new Error('Choose a crop up to 8192 pixels per side and 32 megapixels.')
}

export function cropFileName(name: string) {
  const stem = (name.split(/[\\/]/).at(-1) ?? '').replace(/\.[^.]*$/, '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 150) || 'image'
  return stem.replace(/-crop$/, '') + '-crop.png'
}
