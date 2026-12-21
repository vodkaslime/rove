import { withoutMarkdownComments } from './markdown-comments.js'
import { parser } from '@lezer/markdown'
import type { ReuseKind } from './document-reuse.js'
import type { NoteSummary } from './document.js'
import { editMarkdownMetadata, frontmatterRegion, markdownMetadata } from './markdown-metadata.js'
import { markdownTree, type MarkdownNode } from './markdown-links.js'
import { applyLinkEdits, rewriteMarkdownLinks, type LinkEdit } from './markdown-relocation.js'
import { outdentMarkdownPassage } from './markdown-indentation.js'

export const markdownReuseKeys = { kind: 'rove-reuse', title: 'rove-reuse-title' } as const
export interface MarkdownFileRecord { path: string; text: string; version: string }
export interface MarkdownReusable extends MarkdownFileRecord { kind: ReuseKind; title: string }
export interface MarkdownCapture { path: string; text: string; version: string; from: number; to: number; kind: ReuseKind; title: string }

export function markdownReuse(source: string): { kind: ReuseKind; title?: string } | undefined {
  const metadata = markdownMetadata(source), kind = metadata.properties[markdownReuseKeys.kind], title = metadata.properties[markdownReuseKeys.title]
  return !metadata.warning && (kind === 'template' || kind === 'fragment') ? { kind, title: typeof title === 'string' ? title.slice(0, 500) : undefined } : undefined
}
export function markMarkdownReuse(source: string, kind?: ReuseKind, title?: string) {
  for (const [key, value] of [[markdownReuseKeys.kind, kind], [markdownReuseKeys.title, title]] as const) {
    const field = markdownMetadata(source).fields.find(field => field.key === key)
    if (value === undefined) { if (field) source = editMarkdownMetadata(source, { type: 'remove', key }) }
    else source = editMarkdownMetadata(source, { type: field ? 'set' : 'add', key, value })
  }
  return source
}

/** Copy exact body text while carrying reference definitions outside a selected
 * passage. Fresh labels prevent a destination document's definitions from
 * changing the meaning of the inserted content. No Markdown is serialized. */
export function captureMarkdownFragment(source: string, from: number, to: number, identity: string = crypto.randomUUID(), normalize: (text: string) => string = text => text): string {
  const region = frontmatterRegion(source), start = region.present ? region.end : source.startsWith('\ufeff') ? 1 : 0
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < start || to > source.length || from >= to || !source.slice(from, to).trim()) throw new Error('Select Markdown body content to save as a fragment.')
  withoutMarkdownComments(source, from, to)
  const definitions = new Map<string, MarkdownNode>(), used = new Map<string, string>(), labels = new Map<number, { from: number; to: number }>(), edits: LinkEdit[] = [], appended: string[] = []
  const walk = (node: MarkdownNode, visit: (node: MarkdownNode) => void) => { visit(node); node.children?.forEach(child => walk(child, visit)) }
  const root = markdownTree(source)
  walk(root, node => { if (node.type === 'definition' && node.identifier && !definitions.has(node.identifier)) definitions.set(node.identifier, node) })
  parser.parse(source).iterate({ enter(node) { if (['Link', 'Image', 'LinkReference'].includes(node.name)) { const label = node.node.getChild('LinkLabel'); if (label) labels.set(node.from, { from: label.from, to: label.to }) } } })
  const add = (at: { from: number; to: number }, after: string) => edits.push({ ...at, before: source.slice(at.from, at.to), after })
  const token = (id: string) => { let value = used.get(id); if (!value) { value = 'rove-' + identity + '-' + used.size; used.set(id, value) }; return value }
  walk(root, node => {
    const left = node.position?.start.offset, right = node.position?.end.offset
    if (left === undefined || right === undefined || right <= from || left >= to) return
    if (['link', 'image', 'linkReference', 'imageReference', 'definition'].includes(node.type) && (left < from || right > to)) throw new Error('Select the complete Markdown link or reference before saving a fragment.')
    if (!['linkReference', 'imageReference', 'definition'].includes(node.type) || !node.identifier || !definitions.has(node.identifier)) return
    const value = token(node.identifier), label = labels.get(left)
    if (label) add(label, '[' + value + ']')
    else if (node.type !== 'definition') add({ from: right, to: right }, '[' + value + ']')
    else throw new Error('A reference could not be copied without changing its source.')
  })
  for (const [id, value] of used) {
    const definition = definitions.get(id)!, left = definition.position!.start.offset!, right = definition.position!.end.offset!
    if (left >= from && right <= to) continue
    const label = labels.get(left)
    if (!label) throw new Error('A reference could not be copied without changing its source.')
    appended.push(outdentMarkdownPassage(source, left, source.slice(left, label.from) + '[' + value + ']' + source.slice(label.to, right)))
  }
  const local = edits.filter(edit => edit.from >= from && edit.to <= to).sort((a, b) => a.from - b.from).map(edit => ({ ...edit, from: edit.from - from, to: edit.to - from }))
  const eol = region.eol
  return normalize(withoutMarkdownComments(applyLinkEdits(source.slice(from, to), local))) + (appended.length ? eol + eol + appended.join(eol) : '')
}

export function copyMarkdownContent(source: string, from: string, to: string, summaries: readonly NoteSummary[], fragment = false) {
  const result = rewriteMarkdownLinks(from, withoutMarkdownComments(source), from, to, summaries, fragment)
  if (result.unresolved.length) throw new Error('Some reusable links are ambiguous. Resolve them before copying this content.')
  return result.text
}
