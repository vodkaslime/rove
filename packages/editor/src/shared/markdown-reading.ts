import { gfm } from 'micromark-extension-gfm'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { math } from 'micromark-extension-math'
import { mathFromMarkdown } from 'mdast-util-math'
import { documentEmbedHref, markdownAnchors, markdownReferences, markdownTree, type MarkdownNode } from './markdown-links.js'
import { markdownResources } from './markdown-resources.js'
import { textStatistics } from './document-statistics.js'

export function markdownOutline(source: string) {
  const root = markdownTree(source), levels = new Map<number, number>()
  const visit = (node: MarkdownNode) => {
    if (node.type === 'heading' && node.position?.start.offset !== undefined) levels.set(node.position.start.offset, node.depth ?? 1)
    node.children?.forEach(visit)
  }
  visit(root)
  return markdownAnchors(source, root).filter(row => row.title !== undefined).map(row => ({ ...row, title: row.title!, level: levels.get(row.from) ?? 1 }))
}

/** Count authored text, not Markdown punctuation, destinations or metadata.
 * Parse only when the statistics drawer is open; never serialize its input. */
export function markdownStatistics(source: string, locale = 'en', path = 'reading.md') {
  const root = markdownTree(source, { extensions: [gfm(), math()], mdastExtensions: [gfmFromMarkdown(), mathFromMarkdown()] })
  const markers = markdownAnchors(source, root).filter(row => row.markerFrom !== undefined)
  const resources = markdownResources(path, source, root)
  const plain = (node: MarkdownNode): string => node.value ?? (node.children ?? []).map(plain).join('')
  const literal = (raw: string) => plain(markdownTree('x' + raw + 'x')).slice(1, -1)
  const wiki = [
    ...markdownReferences(source, root).filter(row => row.wiki).map(row => ({ from: row.from, to: row.to, label: row.embed ? '' : literal(row.sourceText.slice(2, -2).split('|').at(-1)!) })),
    ...resources.filter(row => row.text.startsWith('![[')).map(row => {
      const alias = row.text.slice(3, -2).split('|')[1]
      return { from: row.from, to: row.to, label: alias && !/^\d{1,4}(?:x\d{1,4})?$/.test(alias.trim()) ? literal(alias) : '' }
    }),
    ...markers.map(row => ({ from: row.markerFrom!, to: row.markerTo!, label: '' })),
  ].sort((a, b) => a.from - b.from)
  const definitions = new Map<string, string>()
  const define = (node: MarkdownNode) => {
    if (node.type === 'definition' && node.identifier && node.url && !definitions.has(node.identifier)) definitions.set(node.identifier, node.url)
    node.children?.forEach(define)
  }
  define(root)
  let blocks = 0, attachments = resources.length
  const body = (node: MarkdownNode): string => {
    if (['definition', 'html', 'math', 'inlineMath'].includes(node.type)) return ''
    if (['heading', 'paragraph', 'code', 'table', 'thematicBreak'].includes(node.type)) blocks++
    if (node.type === 'image' || node.type === 'imageReference') {
      const href = node.url ?? definitions.get(node.identifier ?? '')
      if (href && documentEmbedHref(href)) return ''
      if (!resources.some(row => row.from === node.position?.start.offset)) attachments++
      return node.alt ?? ''
    }
    if (node.type === 'text') {
      const from = node.position?.start.offset, to = node.position?.end.offset
      const spans = wiki.filter(row => row.from >= (from ?? Infinity) && row.to <= (to ?? -1))
      if (!spans.length || from === undefined || to === undefined) return node.value ?? ''
      // Resolve only syntax admitted by the original link/resource parsers.
      // Escaped Wiki-looking text remains literal; decode entities and escapes
      // around each source span without guessing offsets in decoded text.
      let at = from, text = ''
      for (const row of spans) { text += literal(source.slice(at, row.from)) + row.label; at = row.to }
      text += literal(source.slice(at, to))
      return markers.some(row => row.markerFrom! >= from && row.markerTo! <= to) ? text.trimEnd() : text
    }
    if (node.value !== undefined) return node.value
    const separator = ['root', 'list', 'listItem', 'blockquote', 'table', 'tableRow', 'footnoteDefinition'].includes(node.type) ? '\n' : ''
    return (node.children ?? []).map(body).join(separator)
  }
  const text = body(root)
  return { ...textStatistics(text, locale), blocks, attachments }
}
