import { parseFragment, type DefaultTreeAdapterMap } from 'parse5'
import { webAddress, webEmbed, type WebPageDetails } from './document-web.js'
import { markdownContainerLine } from './markdown-container-insertion.js'
import { outdentMarkdownPassage } from './markdown-indentation.js'
import { markdownTree, type MarkdownNode } from './markdown-links.js'
import { frontmatterRegion } from './markdown-metadata.js'

export interface MarkdownWebDetails extends WebPageDetails { display: 'bookmark' | 'embed' }
export interface MarkdownWebCard { from: number; to: number; source: string; details: MarkdownWebDetails }
export interface MarkdownWebTarget { from: number; to: number; details: MarkdownWebDetails; existing: boolean }
type Node = DefaultTreeAdapterMap['node']
const children = (node: Node): Node[] => 'childNodes' in node ? node.childNodes.filter(child => child.nodeName !== '#text' || !!(child as DefaultTreeAdapterMap['textNode']).value.trim()) : []
const text = (node: Node): string | undefined => node.nodeName === '#text' ? (node as DefaultTreeAdapterMap['textNode']).value : undefined
const element = (node: Node | undefined, tag: string): node is DefaultTreeAdapterMap['element'] => !!node && 'tagName' in node && node.tagName === tag
const literal = (node: Node) => 'childNodes' in node && node.childNodes.every(child => text(child) !== undefined) ? node.childNodes.map(child => text(child)).join('') : undefined
const escape = (value: string) => value.replace(/[&<>"\r\n]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\r': '&#13;', '\n': '&#10;' })[char]!)
export function validateMarkdownWebDetails(value: MarkdownWebDetails) {
  webAddress(value.href)
  if (![value.title, value.description, value.siteName].every(field => typeof field === 'string' && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(field))
    || value.title.length > 500 || value.description.length > 2000 || value.siteName.length > 200 || !['bookmark', 'embed'].includes(value.display)) throw new Error('Invalid web card details.')
  if (value.display === 'embed' && !webEmbed(value.href)) throw new Error('Embedded media supports YouTube and Vimeo links. You can keep any web page as a bookmark.')
}
/** Use the existing native card's portable HTML, with readable content in ordinary Markdown. */
export function markdownWebSource(value: MarkdownWebDetails) {
  validateMarkdownWebDetails(value)
  const href = webAddress(value.href)
  return '<figure data-rove-web="" data-href="' + escape(href) + '" data-title="' + escape(value.title) + '" data-description="' + escape(value.description)
    + '" data-site-name="' + escape(value.siteName) + '" data-presentation="' + value.display + '">\n<p><a href="' + escape(href) + '">' + escape(value.title || href)
    + '</a></p>' + (value.description ? '\n<p>' + escape(value.description) + '</p>' : '') + '\n</figure>'
}
/** Recognize only the documented inert card. Edited/unknown HTML stays source; never execute it. */
export function parseMarkdownWebCard(source: string): MarkdownWebDetails | undefined {
  if (!source.includes('data-rove-web') || source.length > 65536 || !/^\s*<figure\s/i.test(source) || !/<\/figure>\s*$/i.test(source)) return
  try {
    let malformed = false
    const nodes = children(parseFragment(source, { onParseError: () => { malformed = true } })), figure = nodes[0]
    if (malformed) return
    if (nodes.length !== 1 || !element(figure, 'figure')) return
    const attrs = new Map(figure.attrs.map(attr => [attr.name, attr.value]))
    if (!attrs.has('data-rove-web') || figure.attrs.some(attr => !['data-rove-web', 'data-href', 'data-title', 'data-description', 'data-site-name', 'data-presentation'].includes(attr.name))) return
    const details: MarkdownWebDetails = { href: attrs.get('data-href') ?? '', title: attrs.get('data-title') ?? '', description: attrs.get('data-description') ?? '', siteName: attrs.get('data-site-name') ?? '', display: (attrs.get('data-presentation') || 'bookmark') as MarkdownWebDetails['display'] }
    validateMarkdownWebDetails(details)
    const paragraphs = children(figure), first = paragraphs[0], second = paragraphs[1]
    if (paragraphs.length !== (details.description ? 2 : 1) || !element(first, 'p') || first.attrs.length) return
    const content = children(first), link = content[0]
    if (content.length !== 1 || !element(link, 'a') || link.attrs.length !== 1 || link.attrs[0]!.name !== 'href'
      || link.attrs[0]!.value !== details.href || literal(link) !== (details.title || details.href)) return
    if (second && (!element(second, 'p') || second.attrs.length || literal(second) !== details.description)) return
    return details
  } catch { return }
}
export function markdownWebCards(source: string): MarkdownWebCard[] {
  if (!source.includes('data-rove-web')) return []
  const result: MarkdownWebCard[] = []
  const visit = (node: MarkdownNode) => {
    if (node.type === 'html') {
      const from = node.position!.start.offset!, to = node.position!.end.offset!, raw = source.slice(from, to)
      const details = parseMarkdownWebCard(outdentMarkdownPassage(source, from, raw))
      if (details) result.push({ from, to, source: raw, details })
    } else node.children?.forEach(visit)
  }
  visit(markdownTree(source)); return result
}
export function markdownWebTarget(source: string, from: number, to: number): MarkdownWebTarget {
  const invalid: () => never = () => { throw new Error('Place the cursor in an empty paragraph, a standalone web link or a web card.') }
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || from > to || to > source.length) invalid()
  if (from < frontmatterRegion(source).end) invalid()
  const card = markdownWebCards(source).find(card => card.from <= from && card.to >= to)
  if (card) return { ...card, existing: true }
  const blank: MarkdownWebDetails = { href: '', title: '', description: '', siteName: '', display: 'bookmark' }
  const find = (nodes: MarkdownNode[]): MarkdownNode | undefined => {
    const node = nodes.find(node => node.position!.start.offset! <= from && node.position!.end.offset! >= to)
    return node && ['list', 'listItem', 'blockquote'].includes(node.type) ? find(node.children ?? []) : node
  }
  const node = find(markdownTree(source).children ?? [])
  if (!node) {
    const lineStart = source.lastIndexOf('\n', Math.max(0, from - 1)) + 1, lineEnd = source.indexOf('\n', to)
    if (from !== to || (source.slice(lineStart, lineEnd < 0 ? undefined : lineEnd).trim() && !markdownContainerLine(source, from))) invalid()
    return { from, to, details: blank, existing: false }
  }
  if (node!.type !== 'paragraph') invalid()
  const start = node!.position!.start.offset!, end = node!.position!.end.offset!, raw = source.slice(start, end).trim()
  let href = '', title = ''
  try { href = webAddress(raw) } catch {
    const link = node!.children?.length === 1 && node!.children[0]
    if (!link || link.type !== 'link' || !link.url || link.children?.some(child => child.type !== 'text')) invalid()
    href = webAddress(link!.url); title = link!.children?.map(child => child.value ?? '').join('') ?? ''
  }
  return { from: start, to: end, details: { ...blank, href, title }, existing: false }
}
