import { documentText, type DocumentBlock } from './document.js'

/** Count authored body text, table cells and captions, never URLs or file metadata. */
export function documentStatistics(blocks: DocumentBlock[], locale = 'en') {
  let count = 0, attachments = 0
  const body = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.map(block => {
    count++
    if (['image', 'audio', 'video', 'file'].includes(block.type)) attachments++
    return { id: block.id, type: block.type, content: block.content,
      ...(typeof block.props?.caption === 'string' ? { props: { caption: block.props.caption } } : {}),
      ...(block.children ? { children: body(block.children) } : {}) }
  })
  const text = documentText(body(blocks))
  return { ...textStatistics(text, locale), blocks: count, attachments }
}

export function textStatistics(text: string, locale = 'en') {
  let words = 0, characters = 0, withoutSpaces = 0
  for (const part of new Intl.Segmenter(locale, { granularity: 'word' }).segment(text)) if (part.isWordLike) words++
  for (const part of new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(text)) {
    // Structural separators are not authored characters.
    if (/^[\r\n\t]+$/.test(part.segment)) continue
    characters++
    if (!/^\s+$/u.test(part.segment)) withoutSpaces++
  }
  return { words, characters, withoutSpaces, readingMinutes: Math.ceil(words / 200) }
}
