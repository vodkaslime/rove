import { Text, type EditorState, type TransactionSpec } from '@codemirror/state'
import { isolateHistory } from '@codemirror/commands'
import { markdownGfmTree, type MarkdownNode } from '../shared/markdown-links.js'
import { markdownResources, markdownMediaResources, markdownResourceHref, type MarkdownMediaResource } from '../shared/markdown-resources.js'
import { validateMarkdownImageValue, type MarkdownImageValue } from '../shared/markdown-image-presentation.js'
import type { SourceAttachment, SourceReplacement } from '../shared/source-attachments.js'
import { attachmentMediaType } from '../shared/media.js'
import { fileText } from './source-text.js'
export type { MarkdownImageValue } from '../shared/markdown-image-presentation.js'

export interface MarkdownImageTarget { path: string; resource: MarkdownMediaResource; table: boolean }
const changed = 'The image changed. Close this panel and open it again.'
export function markdownImageTarget(state: EditorState, path: string, at = state.selection.main.head): MarkdownImageTarget {
  if (state.readOnly) throw new Error('Switch to editing to change this document.')
  const source = state.doc.toString(), tree = markdownGfmTree(source)
  const resource = markdownMediaResources(path, source, tree).find(item => item.image && item.mediaType.startsWith('image/') && item.from <= at && at < item.to)
  if (!resource) throw new Error('Place the cursor in a Markdown image.')
  let table = false
  const visit = (node: MarkdownNode) => {
    if (node.type === 'tableCell' && node.position!.start.offset! <= resource.from && node.position!.end.offset! >= resource.to) table = true
    node.children?.forEach(visit)
  }
  visit(tree)
  return { path, resource, table }
}

const lines = (text: string) => text.replace(/\r/g, '&#13;').replace(/\n/g, '&#10;')
const escape = (text: string) => lines(text.replace(/[!-/:-@\[-`{-~]/g, '\\$&'))
const title = (text: string) => lines(text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\\/g, '\\\\'))
function imageSyntax(href: string, value: MarkdownImageValue, table: boolean) {
  const dimensions = value.width ? String(value.width) + (value.height ? 'x' + value.height : '') : ''
  const destination = '<' + href.replace(/[\s<>\\|]/g, char => encodeURIComponent(char)).replace(/&/g, '&amp;') + '>'
  return '![' + escape(value.alt) + (dimensions ? (table ? '\\|' : '|') + dimensions : '') + '](' + destination + (value.title ? ' "' + title(value.title).replace(/\|/g, table ? '&#124;' : '|') + '"' : '') + ')'
}
export function markdownImageLink(path: string, asset: string, value: MarkdownImageValue) {
  validateMarkdownImageValue(value)
  const link = imageSyntax(markdownResourceHref(path, asset), value, false), parsed = markdownResources(path, link)[0]
  if (!parsed || parsed.path !== asset || parsed.alt !== value.alt || (parsed.title || '') !== (value.title || '') || parsed.width !== value.width || parsed.height !== value.height)
    throw new Error('This image text cannot be represented without changing its meaning.')
  return link
}
export function markdownImageAttachment(state: EditorState, target: MarkdownImageTarget, value: MarkdownImageValue): { replace: SourceReplacement; image: NonNullable<SourceAttachment['image']> } {
  validateMarkdownImageValue(value); markdownImageEdit(state, target, value)
  const { from, to, text, path, href, title } = target.resource
  return { replace: { from, to, text, kind: 'image' }, image: { previous: { path, href, title }, value: { ...value } } }
}
export function validateImageFile(file: File) {
  if (!attachmentMediaType(file.name, file.type).startsWith('image/') || !attachmentMediaType(file.name, '').startsWith('image/')) throw new Error('Choose an image file.')
  if (file.size > 256 * 1024 * 1024) throw new Error('Choose an attachment up to 256 MiB.')
}
export function markdownImageEdit(state: EditorState, target: MarkdownImageTarget, value: MarkdownImageValue, replacement?: string): TransactionSpec {
  if (state.readOnly) throw new Error('Switch to editing to change this document.')
  const current = markdownImageTarget(state, target.path, target.resource.from)
  if (JSON.stringify(current) !== JSON.stringify(target)) throw new Error(changed)
  const resource = current.resource
  if ((!replacement || replacement === resource.path) && value.alt === resource.alt && (value.title || '') === (resource.title || '') && value.width === resource.width && value.height === resource.height) return {}
  validateMarkdownImageValue(value)
  const dimensions = value.width ? String(value.width) + (value.height ? 'x' + value.height : '') : ''
  const pipe = target.table ? '\\|' : '|'
  let insert: string
  if (!replacement && resource.text.startsWith('![[') && value.alt === resource.alt && !value.title && (value.alt === resource.name || !dimensions)) {
    insert = '![[' + resource.href + (dimensions ? pipe + dimensions : value.alt !== resource.name ? pipe + value.alt : '') + ']]'
  } else {
    // A shared reference remains intact. Only this occurrence becomes inline.
    const href = replacement ? markdownResourceHref(target.path, replacement) : resource.text.startsWith('![[') ? resource.href.split('#')[0]!.split('/').map(part => encodeURIComponent(part)).join('/') + (resource.fragment ? '#' + resource.fragment : '') : resource.href
    insert = imageSyntax(href, value, target.table)
  }
  const changes = { from: resource.from, to: resource.to, insert: Text.of(insert.split('\n')) }
  const edited = state.update({ changes, filter: false }).state, expected = markdownMediaResources(target.path, edited.doc.toString()).find(item => item.from === resource.from)
  // Numeric-looking plain alt text is ambiguous in Obsidian's label convention.
  // Do not silently reinterpret a requested description as dimensions.
  if (!expected || expected.path !== (replacement ?? resource.path) || expected.remote && (!!replacement || expected.href !== resource.href) || expected.alt !== value.alt || (expected.title || '') !== (value.title || '')
    || expected.width !== value.width || expected.height !== value.height) throw new Error('This image text cannot be represented without changing its meaning.')
  if (new TextEncoder().encode(fileText(edited)).length > 1048576) throw new Error('Editor content is limited to 1 MiB.')
  return { changes, annotations: isolateHistory.of('full'), userEvent: 'input.image' }
}

export function resizedMarkdownImage(resource: MarkdownMediaResource, width: number): MarkdownImageValue {
  return { alt: resource.alt, title: resource.title, width,
    ...(resource.width && resource.height ? { height: Math.max(1, Math.min(4096, Math.round(width * resource.height / resource.width))) } : {}) }
}
