import { parser, GFM } from '@lezer/markdown'
import { markdownGfmTree, markdownWikiTarget, libraryReference, type MarkdownNode } from './markdown-links.js'
import { libraryFileId, libraryFilePath, markdownFile } from './markdown-library.js'
import { workspaceReference } from './source-files.js'
import { documentLink, parseDocumentLink } from './document-links.js'
import type { NoteDocument, NoteSummary } from './document.js'
import { rewriteNativeReferences } from './document-link-rewrite.js'
import { mapDocumentStrings } from './document-portability.js'
import { documentAsset } from './media.js'
import { workspaceAsset } from './markdown-resources.js'

export interface LinkEdit { from: number; to: number; before: string; after: string }
export interface LinkRewrite { text: string; edits: LinkEdit[]; unresolved: string[] }
export interface MoveFilePreview { path: string; kind: 'markdown' | 'document'; links: number; edits?: LinkEdit[] }
export interface MarkdownMovePreview { key: string; from: string; to: string; files: MoveFilePreview[]; unresolved: string[] }
export interface MarkdownMoveResult { from: string; to: string; files: string[]; complete: boolean; key: string; error?: string }
export interface MarkdownMoveRecovery extends MarkdownMovePreview { createdAt: string; state: 'pending' | 'complete'; error?: string }

/** Reviewed destination spans also map an open source buffer's caret/history. */
export function applyLinkEdits(source: string, edits: readonly LinkEdit[]) {
  const parts: string[] = []; let offset = 0
  for (const edit of edits) {
    if (!edit || !Number.isSafeInteger(edit.from) || !Number.isSafeInteger(edit.to) || edit.from < offset || edit.to < edit.from || edit.to > source.length || typeof edit.before !== 'string' || typeof edit.after !== 'string' || source.slice(edit.from, edit.to) !== edit.before) throw new Error('The file move recovery record is damaged.')
    parts.push(source.slice(offset, edit.from), edit.after); offset = edit.to
  }
  parts.push(source.slice(offset)); return parts.join('')
}

const excluded = new Set(['node_modules', 'vendor', 'dist', 'build', 'coverage', 'target', '__pycache__'])
export function markdownLocation(path: string, libraries: readonly string[] = []) {
  const library = typeof path === 'string' ? libraries.filter(folder => path.startsWith(folder + '/')).sort((a, b) => b.length - a.length)[0] : undefined
  const visiblePath = library ? path.slice(library.length + 1) : path
  if (typeof path !== 'string' || path !== path.trim() || libraryFilePath(libraryFileId(path)) !== path || !markdownFile(path)
    || path.split('/').some(part => part.length > 180 || /[<>:"|?*]/.test(part) || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))
    || visiblePath.split('/').some(part => part.startsWith('.') || excluded.has(part))
    || path.startsWith('.rove/') || path.startsWith('Notes/assets/') || libraries.some(folder => path.startsWith(folder + '/assets/'))
    || /(?:^|\/)assets\/[a-f0-9]{64}\//.test(path)) throw new Error('Choose a Markdown file location in the document library.')
  return path
}

const encode = (part: string) => encodeURIComponent(part).replace(/[!'()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase())
function relative(from: string, target: string, wiki = false) {
  const base = from.split('/').slice(0, -1), parts = target.split('/')
  while (base.length && parts.length && base[0] === parts[0]) { base.shift(); parts.shift() }
  return [...base.map(() => '..'), ...parts.map(part => wiki ? part : encode(part))].join('/')
}
function suffix(href: string) { const at = href.search(/[?#]/); return at < 0 ? '' : href.slice(at) }
function destination(href: string, path: string, from: string, to: string, wiki: boolean, embedded: boolean, summaries: readonly NoteSummary[], preserveSourceTargets = false) {
  const canonical = parseDocumentLink(href)
  if (canonical) return !preserveSourceTargets && libraryFilePath(canonical.documentId) === from ? documentLink({ ...canonical, documentId: libraryFileId(to) }) : undefined
  if (href.startsWith('#') && preserveSourceTargets && path === from) return relative(to, from, wiki) + href
  if (!href || href.startsWith('#') || href.startsWith('/') || /^[a-z][a-z\d+.-]*:/i.test(href)) return
  let target: string | undefined
  if (wiki) {
    try { const link = libraryReference({ from: path, href, wiki: true }, summaries); if (link) target = libraryFilePath(link.documentId) ?? summaries.find(note => note.id === link.documentId)?.path } catch { return null }
    // Explicit local media paths use the same contained resolution as live media.
    if (embedded) target ??= workspaceReference(path, href.split('#')[0]!.split('/').map(encode).join('/'))
    if (!target || markdownFile(target) && !summaries.some(note => note.path === target)) return null
  } else target = workspaceReference(path, href)
  if (!target || path !== from && target !== from) return
  const fragment = wiki ? href.includes('#') ? href.slice(href.indexOf('#')) : '' : suffix(href)
  const result = relative(path === from ? to : path, target === from && !preserveSourceTargets ? to : target, wiki) + fragment
  return result === href ? undefined : result
}

const linkParser = parser.configure(GFM)

/** Patch destination tokens only. The two parsers share GFM semantics:
 * mdast identifies authored content and Lezer supplies exact URL token ranges. */
export function rewriteMarkdownLinks(path: string, source: string, from: string, to: string, summaries: readonly NoteSummary[], preserveSourceTargets = false): LinkRewrite {
  return rewriteMarkdownDestinations(source, (href, wiki, embedded) => destination(href, path, from, to, wiki, embedded, summaries, preserveSourceTargets))
}

/** Resolve against the original catalog, then relocate both ends exactly once.
 * Sequential rewrites cannot distinguish original paths from newly moved paths. */
export function rewriteLibraryMarkdown(path: string, source: string, locations: ReadonlyMap<string, string>, summaries: readonly NoteSummary[]): LinkRewrite {
  const nextPath = locations.get(path) ?? path
  return rewriteMarkdownDestinations(source, (href, wiki, embedded) => {
    const canonical = parseDocumentLink(href)
    if (canonical) {
      const before = libraryFilePath(canonical.documentId), after = before && locations.get(before)
      return after ? documentLink({ ...canonical, documentId: libraryFileId(after) }) : undefined
    }
    const asset = documentAsset(href), resource = workspaceAsset(href), assetPath = asset?.path ?? resource?.path, assetDestination = assetPath && locations.get(assetPath)
    if (assetDestination) return asset ? 'rove-asset:' + encodeURIComponent(assetDestination) + '#' + encodeURIComponent(asset.mediaType) : 'rove-file:' + encodeURIComponent(assetDestination)
    if (!href || href.startsWith('#') || href.startsWith('/') || /^[a-z][a-z\d+.-]*:/i.test(href)) return
    let target: string | undefined
    if (wiki) {
      try { const link = libraryReference({ from: path, href, wiki: true }, summaries); if (link) target = libraryFilePath(link.documentId) ?? summaries.find(note => note.id === link.documentId)?.path } catch { return null }
      if (embedded) target ??= workspaceReference(path, href.split('#')[0]!.split('/').map(encode).join('/'))
      if (!target || markdownFile(target) && !summaries.some(note => note.path === target)) return null
    } else target = workspaceReference(path, href)
    if (!target || nextPath === path && !locations.has(target)) return
    const fragment = wiki ? href.includes('#') ? href.slice(href.indexOf('#')) : '' : suffix(href)
    const result = relative(nextPath, locations.get(target) ?? target, wiki) + fragment
    return result === href ? undefined : result
  })
}

export function rewriteLibraryNative(document: NoteDocument, locations: ReadonlyMap<string, string>) {
  return rewriteNativeReferences(document, href => {
    const target = parseDocumentLink(href), path = target && libraryFilePath(target.documentId), after = path && locations.get(path)
    if (target && after) return documentLink({ ...target, documentId: libraryFileId(after) })
  })
}

/** Folder moves also relocate actual resources. Exact canonical resource values
 * are portable even inside an extension's fallback; ordinary strings/code and
 * metadata paths must not be guessed or rewritten. */
export function rewriteFolderNative(document: NoteDocument, locations: ReadonlyMap<string, string>) {
  const result = rewriteLibraryNative(document, locations)
  let assets = 0
  const assetChanges: { before: string; after: string }[] = []
  result.document = mapDocumentStrings(result.document, value => {
    const asset = documentAsset(value), workspace = workspaceAsset(value), before = asset?.path ?? workspace?.path, after = before && locations.get(before)
    if (!after) return value
    assets++
    const next = asset ? 'rove-asset:' + encodeURIComponent(after) + '#' + encodeURIComponent(asset.mediaType) : 'rove-file:' + encodeURIComponent(after)
    assetChanges.push({ before: value, after: next }); return next
  })
  const labels = new Map([...locations].map(([from, to]) => [to, { before: from.split('/').at(-1), after: to.split('/').at(-1)! }]))
  const visit = (blocks: NoteDocument['blocks']) => { for (const block of blocks) {
    if (['image', 'audio', 'video', 'file'].includes(block.type) && typeof block.props?.url === 'string') {
      const path = documentAsset(block.props.url)?.path ?? workspaceAsset(block.props.url)?.path, label = path && labels.get(path)
      if (label && block.props.name === label.before) block.props.name = label.after
    }
    if (block.children) visit(block.children)
  } }
  visit(result.document.blocks)
  return { ...result, assets, assetChanges }
}

/** Reuse exact destination-token edits for moves of files or native passages. */
export function rewriteMarkdownDestinations(source: string, rewrite: (href: string, wiki: boolean, embedded: boolean, aliased: boolean) => string | null | undefined): LinkRewrite {
  const root = markdownGfmTree(source), urls = new Map<number, { from: number; to: number }>(), edits: LinkEdit[] = [], unresolved: string[] = []
  linkParser.parse(source).iterate({ enter: node => {
    if (['FencedCode', 'CodeBlock', 'HTMLBlock'].includes(node.name)) return false
    if (['Image', 'Link', 'LinkReference'].includes(node.name)) {
      const url = node.node.getChild('URL')
      if (url) { const angle = source[url.from] === '<' && source[url.to - 1] === '>'; urls.set(node.from, { from: url.from + Number(angle), to: url.to - Number(angle) }) }
    }
  } })
  const add = (href: string, at: { from: number; to: number } | undefined, wiki = false, embedded = false, aliased = false, table = false) => {
    const next = rewrite(href, wiki, embedded, aliased)
    if (next === null) { unresolved.push(href); return }
    if (next === undefined) return
    if (!at) throw new Error('A link could not be updated without changing its source. Edit the link before moving.')
    // Preserve the meaning of decoded entities/escapes without changing the
    // surrounding authored angle brackets, label, title or whitespace.
    const after = wiki ? table ? next.replace(/\|/g, '\\|') : next : next.replace(/&/g, '&amp;').replace(/[<>"'()\\\s]/g, encode)
    if (after !== source.slice(at.from, at.to)) edits.push({ ...at, before: source.slice(at.from, at.to), after })
  }
  const visit = (node: MarkdownNode, table = false) => {
    table ||= node.type === 'tableCell'
    if (['code', 'inlineCode', 'html'].includes(node.type)) return
    const at = node.position?.start.offset, end = node.position?.end.offset
    if (at !== undefined && end !== undefined) {
      if (node.url && ['link', 'image', 'definition'].includes(node.type)) add(node.url, urls.get(at))
      if (['paragraph', 'heading', 'tableCell'].includes(node.type)) {
        const protectedNodes: MarkdownNode[] = []
        const protect = (child: MarkdownNode) => {
          if (['code', 'inlineCode', 'html', 'link', 'linkReference', 'image', 'imageReference'].includes(child.type)) protectedNodes.push(child)
          else child.children?.forEach(protect)
        }
        node.children?.forEach(protect)
        for (const match of source.slice(at, end).matchAll(/!?\[\[([^\]\r\n]+)\]\]/g)) {
          const start = at + match.index!, prefix = source.slice(at, start)
          if ((/\\+$/.exec(prefix)?.[0].length ?? 0) % 2 || source[start - 1] === '!'
            || protectedNodes.some(child => child.position!.start.offset! < start + match[0].length && child.position!.end.offset! > start)) continue
          const target = markdownWikiTarget(match[1]!, table), offset = start + (match[0].startsWith('!') ? 3 : 2)
          add(target.href, { from: offset + target.from, to: offset + target.to }, true, match[0].startsWith('!'), target.aliased, table)
        }
      }
    }
    node.children?.forEach(child => visit(child, table))
  }
  visit(root)
  edits.sort((a, b) => a.from - b.from)
  let text = source, end = source.length
  for (const edit of [...edits].reverse()) { if (edit.to > end) throw new Error('The document contains overlapping link destinations.'); text = text.slice(0, edit.from) + edit.after + text.slice(edit.to); end = edit.from }
  return { text, edits, unresolved: [...new Set(unresolved)] }
}

/** Only actual inline link values belong to the editor; opaque block/provider
 * data, code strings and immutable history keep their original values. */
export function rewriteNativeFileLinks(document: NoteDocument, from: string, to: string) {
  return rewriteNativeReferences(document, href => {
    const target = parseDocumentLink(href)
    if (target && libraryFilePath(target.documentId) === from) return documentLink({ ...target, documentId: libraryFileId(to) })
  })
}
