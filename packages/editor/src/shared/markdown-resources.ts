import { readMarkdownComments } from './markdown-comments.js'
import { markdownImagePresentation } from './markdown-image-presentation.js'
import { documentEmbedHref, markdownReferences, markdownGfmTree, type MarkdownNode } from './markdown-links.js'
import { attachmentMediaType, documentAsset } from './media.js'
import { workspaceReference } from './source-files.js'
import { libraryFileId, markdownFile } from './markdown-library.js'
import { webAddress } from './document-web.js'
import type { AttachmentLibrary, AttachmentReference, AttachmentUse } from './attachment-library.js'

export interface MarkdownResource { remote?: false; path: string; href: string; from: number; to: number; text: string; image: boolean; name: string; mediaType: string; alt: string; title?: string; width?: number; height?: number; fragment?: string }
export type MarkdownMediaResource = MarkdownResource | (Omit<MarkdownResource, 'remote' | 'path' | 'image'> & { remote: true; path?: never; image: true })
export function workspaceAsset(url: string) {
  if (!url.startsWith('rove-file:')) return
  try {
    const path = decodeURIComponent(url.slice(10))
    if (!path || path.startsWith('/') || /[\\\x00-\x1f]/.test(path) || path.split('/').some(part => !part || part === '.' || part === '..')) return
    return { path, name: path.split('/').at(-1)!, mediaType: attachmentMediaType(path, '') }
  } catch { return }
}
export function resourceUrl(path: string) {
  const url = 'rove-asset:' + encodeURIComponent(path) + '#' + encodeURIComponent(attachmentMediaType(path, ''))
  try { if (documentAsset(url)) return url } catch {}
  return 'rove-file:' + encodeURIComponent(path)
}
export function markdownResourceHref(from: string, path: string) {
  const base = from.split('/').slice(0, -1), target = path.split('/')
  while (base.length && target.length && base[0] === target[0]) { base.shift(); target.shift() }
  return [...base.map(() => '..'), ...target.map(part => encodeURIComponent(part).replace(/[!'()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase()))].join('/')
}
export function markdownResourceLink(from: string, path: string, name: string, image: boolean) {
  return (image ? '!' : '') + '[' + name.replace(/[\r\n]/g, ' ').replace(/[\\\[\]]/g, '\\$&') + '](' + markdownResourceHref(from, path) + ')'
}
/** Wiki attachments use literal filenames and fragments. Explicit relative
 * destinations supplied by collection import share the normal file owner. */
export function markdownResourcePath(path: string, href: string, wiki = false) {
  if (wiki && (documentEmbedHref(href, true) || href.startsWith('/') || /^[a-z][a-z\d+.-]*:/i.test(href))) return
  const resolved = workspaceReference(path, wiki ? href.split('#')[0]!.split('/').map(encodeURIComponent).join('/') : href)
  // Folder links remain authored links, not attachments. Use the resource
  // reader's path contract so discovery cannot emit an unreadable reference.
  return resolved && !markdownFile(resolved) && !resolved.endsWith('.rove.json')
    && workspaceAsset('rove-file:' + encodeURIComponent(resolved)) ? resolved : undefined
}
/** Storage and retention enumerate only local files. Presentation can also
 * expose authored web images without acquiring a file or making a request. */
export function markdownResources(path: string, source: string, root = markdownGfmTree(source)): MarkdownResource[] {
  return scanResources(path, source, root, false).filter((item): item is MarkdownResource => !item.remote)
}
export function markdownMediaResources(path: string, source: string, root = markdownGfmTree(source)): MarkdownMediaResource[] {
  return scanResources(path, source, root, true)
}
function scanResources(path: string, source: string, root: MarkdownNode, remoteImages: boolean): MarkdownMediaResource[] {
  const definitions = new Map<string, MarkdownNode>(), result: MarkdownMediaResource[] = []
  const scan = (node: MarkdownNode) => { if (node.type === 'definition' && node.identifier && node.url && !definitions.has(node.identifier.toLowerCase())) definitions.set(node.identifier.toLowerCase(), node); node.children?.forEach(scan) }
  scan(root)
  const add = (href: string | undefined, from: number, to: number, image: boolean, wiki = false, presentation: { alt?: string; title?: string; width?: number; height?: number } = {}) => {
    if (!href || image && documentEmbedHref(href, wiki)) return
    const resolved = markdownResourcePath(path, href, wiki)
    if (!resolved) {
      if (remoteImages && image && !wiki) {
        try {
          const url = new URL(webAddress(href)), name = url.pathname.split('/').at(-1) || url.hostname
          const mediaType = attachmentMediaType(url.pathname, '')
          result.push({ remote: true, href, from, to, text: source.slice(from, to), image: true, name,
            mediaType: mediaType.startsWith('image/') ? mediaType : 'image/*', ...markdownImagePresentation(presentation.alt ?? '', presentation.title) })
        } catch { /* Other schemes retain their literal source. */ }
      }
      return
    }
    const name = resolved.split('/').at(-1)!
    const mediaType = attachmentMediaType(resolved, '')
    if (image && !wiki && mediaType.startsWith('image/') && presentation.alt !== undefined) presentation = markdownImagePresentation(presentation.alt, presentation.title)
    result.push({ path: resolved, href, from, to, text: source.slice(from, to), image, name, mediaType, ...presentation, alt: presentation.alt ?? name, fragment: href.includes('#') ? href.slice(href.indexOf('#') + 1) : undefined })
  }
  const visit = (node: MarkdownNode, table = false) => {
    table ||= node.type === 'table'
    if (['code', 'inlineCode', 'html', 'definition'].includes(node.type)) return
    const from = node.position?.start.offset, to = node.position?.end.offset
    if (from !== undefined && to !== undefined) {
      if (['image', 'imageReference', 'link', 'linkReference'].includes(node.type)) {
        const definition = definitions.get(node.identifier?.toLowerCase() ?? '')
        add(node.url ?? definition?.url, from, to, node.type.startsWith('image'), false, { alt: node.alt, title: node.title ?? definition?.title })
        // A linked thumbnail owns two resources: its image and the link target.
        node.children?.forEach(child => visit(child, table)); return
      }
      if (node.type === 'text') for (const match of source.slice(from, to).matchAll(/!\[\[([^\]\r\n]+)\]\]/g)) {
        const at = from + match.index!, prefix = source.slice(from, at)
        if ((/\\+$/.exec(prefix)?.[0].length ?? 0) % 2) continue
        const [target, label] = (table ? match[1]!.replace(/\\\|/g, '|') : match[1]!).split('|'), size = label && /^(\d{1,4})(?:x(\d{1,4}))?$/.exec(label.trim())
        const width = size && Number(size[1]), height = size && size[2] ? Number(size[2]) : undefined
        add(target!.trim(), at, at + match[0].length, match[0].startsWith('!'), true, size ? { width: width && width <= 4096 ? width : undefined, height: height && height <= 4096 ? height : undefined } : { alt: label?.trim() })
      }
    }
    node.children?.forEach(child => visit(child, table))
  }
  visit(root)
  for (const reference of markdownReferences(source, root)) if (reference.wiki && !reference.embed) add(reference.href, reference.from, reference.to, false, true)
  return result.sort((a, b) => a.from - b.from)
}
export function markdownAttachmentReferences(path: string, source: string): AttachmentReference[] {
  const entries = new Map<string, AttachmentReference>()
  const discussions = readMarkdownComments(source)
  if (discussions.warning) throw new Error(discussions.warning)
  const sources = [{ text: source, prefix: 'markdown:', at: undefined as number | undefined }]
  for (const thread of Object.values(discussions.threads)) for (const comment of Object.values(thread.comments)) {
    if (comment.suggestion) for (const [part, text] of [['before', comment.suggestion.passage.text], ['after', comment.suggestion.replacement]] as const)
      sources.push({ text, prefix: 'suggestion:' + comment.id + ':' + part + ':', at: discussions.region?.from })
  }
  for (const fragment of sources) for (const reference of markdownResources(path, fragment.text)) {
    let item = entries.get(reference.path)
    if (!item) { item = { path: reference.path, name: reference.name, mediaType: reference.mediaType, url: resourceUrl(reference.path), blockIds: [], passage: { offset: fragment.at ?? reference.from, text: fragment.at === undefined ? reference.text : source.slice(fragment.at, fragment.at + 30) } }; entries.set(reference.path, item) }
    item.blockIds.push(fragment.prefix + reference.from)
  }
  return [...entries.values()]
}
export function markdownAttachmentUse(path: string, title: string, reference: AttachmentReference, source: AttachmentUse['source']): AttachmentUse {
  return { path, title, documentId: libraryFileId(path), source, blockIds: reference.blockIds, passage: reference.passage }
}
export function withMarkdownAttachmentDrafts(library: AttachmentLibrary, drafts: { path: string; text: string }[]): AttachmentLibrary {
  const result = structuredClone(library), entries = new Map(result.entries.map(entry => [entry.path, entry]))
  for (const draft of drafts) {
    if (!markdownFile(draft.path)) continue
    for (const reference of markdownAttachmentReferences(draft.path, draft.text)) {
      let entry = entries.get(reference.path)
      if (!entry) { entry = { ...reference, status: 'unavailable', uses: [] }; entries.set(reference.path, entry) }
      entry.uses.push(markdownAttachmentUse(draft.path, draft.path.split('/').at(-1)!, reference, 'draft'))
    }
  }
  result.entries = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path))
  return result
}
