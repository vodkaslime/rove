import type { Json } from './document.js'

export const inlineImageType = 'roveInlineImage'
export interface InlineImageProps { url: string; alt: string; caption: string; width: number; height: number; href: string }

/** Table cells contain inline content, not image blocks. Keep their media in
 * the same document tree so references, retention and transfers still own it. */
export function mapInlineImages(value: Json, change: (props: InlineImageProps) => Json): Json {
  if (Array.isArray(value)) return value.map(item => mapInlineImages(item, change))
  if (!value || typeof value !== 'object') return value
  if (value.type === inlineImageType) return change(value.props as unknown as InlineImageProps)
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapInlineImages(item, change)]))
}

export function inlineImage(props: Partial<InlineImageProps>): Json {
  return { type: inlineImageType, props: { url: '', alt: '', caption: '', width: 0, height: 0, href: '', ...props } }
}
