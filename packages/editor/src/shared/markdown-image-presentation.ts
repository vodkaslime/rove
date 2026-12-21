export interface MarkdownImageValue { alt: string; title?: string; width?: number; height?: number }

/** Obsidian-compatible dimensions belong to this image occurrence's label. */
export function markdownImagePresentation(alt: string, title?: string): MarkdownImageValue {
  const size = /^(.*)\|(\d{1,4})(?:x(\d{1,4}))?$/s.exec(alt)
  const width = size && Number(size[2]), height = size?.[3] ? Number(size[3]) : undefined
  if (!width || width > 4096 || height !== undefined && (!height || height > 4096)) return { alt, title }
  return { alt: size![1]!, title, width, ...(height ? { height } : {}) }
}

export function validateMarkdownImageValue(value: MarkdownImageValue) {
  if (typeof value.alt !== 'string' || value.alt.length > 5000 || /\0/.test(value.alt)
    || value.title !== undefined && (typeof value.title !== 'string' || value.title.length > 5000 || /\0/.test(value.title)))
    throw new Error('Use up to 5,000 characters without null bytes for image text.')
  if ([value.width, value.height].some(size => size !== undefined && (!Number.isInteger(size) || size < 1 || size > 4096)) || value.height && !value.width)
    throw new Error('Choose image dimensions between 1 and 4096 pixels, with a width before a height.')
}
