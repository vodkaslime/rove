import { fromMarkdown, type Options } from 'mdast-util-from-markdown'
import { gfm } from 'micromark-extension-gfm'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import type { NoteSummary } from './document.js'
import { documentLink, parseDocumentLink, type DocumentLink } from './document-links.js'
import { libraryFileId, libraryFilePath, markdownFile } from './markdown-library.js'

export interface LibraryLinkRequest { from: string; href: string; wiki?: boolean }
export interface ResolvedLibraryLink extends DocumentLink { summary: NoteSummary }
export type LibraryLinkPreview = { kind: 'existing'; target: ResolvedLibraryLink } | { kind: 'missing'; path: string }
export interface MarkdownReference { from: number; to: number; href: string; wiki: boolean; excerpt: string; sourceText: string; embed?: boolean }
export interface MarkdownNode { type: string; value?: string; url?: string; identifier?: string; alt?: string; title?: string; depth?: number; ordered?: boolean; start?: number | null; children?: MarkdownNode[]; position?: { start: { offset?: number }; end: { offset?: number } } }
const unavailable = 'The linked document is unavailable or its identity is ambiguous. Check the library and Trash.'
const plain = (node: MarkdownNode): string => node.value ?? (node.children ?? []).map(plain).join('')

export function markdownTree(source: string, options?: Options) {
  // Mask metadata in place, preserving offsets and every original byte.
  const bom = source.startsWith('\ufeff') ? 1 : 0, input = source.slice(bom)
  const opening = /^---[\t ]*\r?\n/.exec(input)
  const closing = opening ? /^(?:---|\.\.\.)[\t ]*(?:\r?\n|$)/m.exec(input.slice(opening[0].length)) : undefined
  const end = opening && closing ? opening[0].length + closing.index + closing[0].length : 0
  const root = fromMarkdown(end ? input.slice(0, end).replace(/[^\r\n]/g, ' ') + input.slice(end) : input, options) as MarkdownNode
  if (bom) {
    // mdast discards an initial BOM from its offset coordinate system.
    const shift = (node: MarkdownNode) => { if (node.position) { node.position.start.offset!++; node.position.end.offset!++ }; node.children?.forEach(shift) }
    shift(root)
  }
  return root
}
export function markdownGfmTree(source: string) { return markdownTree(source, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }) }

/** Offsets within an authored Wiki body. The table escape on an alias separator
 * belongs to the delimiter, so exact destination edits must leave it in place. */
export function markdownWikiTarget(body: string, table = false) {
  const pipe = body.indexOf('|'), end = pipe < 0 ? body.length : pipe - Number(table && body[pipe - 1] === '\\')
  const authored = body.slice(0, end), href = authored.trim(), from = authored.indexOf(href)
  return { href, from, to: from + href.length, aliased: pipe >= 0 }
}

/** Each table backlink represents one link. Its visible label is more useful
 * than repeating the complete cell with every path and authored line break. */
function tableLinkLabel(node: MarkdownNode): string {
  if (node.type === 'html') return /^<br\s*\/?\s*>$/i.test(node.value ?? '') ? ' ' : ''
  if (node.type === 'image' || node.type === 'imageReference') return node.alt ?? ''
  if (node.type === 'break') return ' '
  return node.value ?? (node.children ?? []).map(tableLinkLabel).join('')
}
const tableExcerpt = (node: MarkdownNode) => tableLinkLabel(node).replace(/\s+/g, ' ').trim().slice(0, 240)

/** Document embeds share authored link semantics; ordinary media never does. */
export function documentEmbedHref(href: string, wiki = false): boolean {
  const canonical = parseDocumentLink(href)
  if (canonical) { const path = libraryFilePath(canonical.documentId); return !path || markdownFile(path) }
  if (/^[a-z][a-z\d+.-]*:/i.test(href) || href.startsWith('/')) return false
  let path = href.split('#')[0]!
  try { if (!wiki) path = decodeURIComponent(path) } catch { return false }
  return !path || markdownFile(path) || path.endsWith('.rove.json') || wiki && !/\.[a-z\d]+$/i.test(path)
}

/** Parse authored links and document embeds, never code, HTML, ordinary media or metadata. */
export function markdownReferences(source: string, root = markdownGfmTree(source)): MarkdownReference[] {
  const definitions = new Map<string, string>(), result: MarkdownReference[] = []
  const walk = (node: MarkdownNode, visit: (node: MarkdownNode) => void) => { visit(node); node.children?.forEach(child => walk(child, visit)) }
  walk(root, node => { if (node.type === 'definition' && node.identifier && node.url && !definitions.has(node.identifier.toLowerCase())) definitions.set(node.identifier.toLowerCase(), node.url) })
  const visit = (node: MarkdownNode, passage = '', table = false) => {
    table ||= node.type === 'tableCell'
    if (['code', 'inlineCode', 'html', 'definition'].includes(node.type)) return
    if (['paragraph', 'heading', 'tableCell'].includes(node.type)) {
      passage = plain(node).slice(0, 240)
      // Inline emphasis may divide a Wiki alias into several text nodes. Scan
      // its authored passage once, excluding actual code, HTML and link/media
      // nodes, so authoring and navigation retain the same reference identity.
      const start = node.position?.start.offset, end = node.position?.end.offset
      if (start !== undefined && end !== undefined) {
        const protectedNodes: MarkdownNode[] = []
        walk(node, child => { if (['code', 'inlineCode', 'html', 'definition', 'link', 'linkReference', 'image', 'imageReference'].includes(child.type)) protectedNodes.push(child) })
        for (const match of source.slice(start, end).matchAll(/!?\[\[([^\]\r\n]+)\]\]/g)) {
          const from = start + match.index!, to = from + match[0].length, prefix = source.slice(start, from)
          if ((/\\+$/.exec(prefix)?.[0].length ?? 0) % 2 || source[from - 1] === '!'
            || protectedNodes.some(child => child.position!.start.offset! < to && child.position!.end.offset! > from)) continue
          const embed = match[0].startsWith('!'), { href, aliased } = markdownWikiTarget(match[1]!, table)
          if (!embed || documentEmbedHref(href, true)) {
            const label = table && aliased ? tableExcerpt(markdownGfmTree(match[1]!.slice(match[1]!.indexOf('|') + 1).replace(/\\\|/g, '|'))) : undefined
            const excerpt = table ? label || href.split('/').at(-1)!.slice(0, 240) : passage
            result.push({ from, to, href, wiki: true, excerpt, sourceText: match[0], ...(embed ? { embed: true } : {}) })
          }
        }
      }
    }
    const from = node.position?.start.offset, to = node.position?.end.offset
    if (from !== undefined && to !== undefined) {
      const image = node.type === 'image' || node.type === 'imageReference'
      const href = node.type === 'link' || node.type === 'image' ? node.url : node.type === 'linkReference' || node.type === 'imageReference' ? definitions.get(node.identifier?.toLowerCase() ?? '') : undefined
      if (href) {
        if (!image || documentEmbedHref(href)) result.push({ from, to, href, wiki: false, excerpt: table ? tableExcerpt(node) || passage : passage, sourceText: source.slice(from, to), ...(image ? { embed: true } : {}) })
        return
      }
    }
    node.children?.forEach(child => visit(child, passage, table))
  }
  visit(root); return result.sort((a, b) => a.from - b.from)
}

/** Slice exact source bytes by the same anchors used for normal navigation.
 * A heading embeds its sibling section. A ^block marker belongs to its paragraph.
 */
export function markdownPassage(source: string, anchor?: string): { text: string; from: number; to: number } {
  if (!anchor) return { text: source, from: 0, to: source.length }
  if (anchor.startsWith('^')) {
    const block = markdownAnchors(source).find(row => row.anchor === anchor)
    if (!block) throw new Error('The linked passage no longer exists.')
    return { from: block.from, to: block.to, text: source.slice(block.from, block.to) }
  }
  const at = markdownAnchor(source, anchor)
  if (at === undefined) throw new Error('The linked passage no longer exists.')
  const find = (rows: MarkdownNode[]): { from: number; to: number } | undefined => {
    for (let i = 0; i < rows.length; i++) {
      const node = rows[i]!
      if (node.position?.start.offset === at && (node.type === 'heading' || node.type === 'paragraph')) {
        let to = node.position.end.offset!
        if (node.type === 'heading') for (let j = i + 1; j < rows.length; j++) {
          if (rows[j]!.type === 'heading' && (rows[j]!.depth ?? 1) <= (node.depth ?? 1)) break
          to = rows[j]!.position?.end.offset ?? to
        }
        return { from: at, to }
      }
      const nested = node.children && find(node.children); if (nested) return nested
    }
  }
  const range = find(markdownTree(source).children ?? [])
  if (!range) throw new Error('The linked passage no longer exists.')
  return { ...range, text: source.slice(range.from, range.to) }
}

export function validateLibraryLink(input: LibraryLinkRequest) {
  if (!input || typeof input.from !== 'string' || typeof input.href !== 'string' || input.href.length > 4096 || input.wiki !== undefined && typeof input.wiki !== 'boolean'
    || input.from.length > 4096 || !relativePath('root.md', input.from) || /[\x00-\x1f]/.test(input.href) || !input.href.trim()) throw new Error('Invalid document link.')
}

function relativePath(from: string, path: string) {
  if (path.startsWith('/') || /[\\\x00-\x1f]/.test(path)) return
  const parts = from.split('/').slice(0, -1)
  for (const part of path.split('/')) {
    if (part === '..') { if (!parts.length) return; parts.pop() }
    else if (part && part !== '.') parts.push(part)
  }
  const result = parts.join('/')
  return libraryFilePath(libraryFileId(result)) ? result : undefined
}

/** Resolve against the bounded library. Ambiguous aliases never pick an arbitrary file. */
export function libraryReference(input: LibraryLinkRequest, notes: readonly NoteSummary[]): DocumentLink | undefined {
  validateLibraryLink(input)
  const from = relativePath('root.md', input.from)!
  const canonical = parseDocumentLink(input.href)
  if (canonical) return canonical
  if (/^[a-z][a-z\d+.-]*:/i.test(input.href) || input.href.startsWith('/')) return
  const hash = input.href.indexOf('#'), raw = hash < 0 ? input.href : input.href.slice(0, hash)
  let path: string, blockId: string | undefined
  try { path = input.wiki ? raw : decodeURIComponent(raw); blockId = hash < 0 ? undefined : input.wiki ? input.href.slice(hash + 1) : decodeURIComponent(input.href.slice(hash + 1)) } catch { return }
  if (blockId && (blockId.length > 200 || /[\x00-\x1f]/.test(blockId))) return
  const target = (documentId: string): DocumentLink => ({ documentId, ...(blockId ? { blockId } : {}) })
  if (!path) return target(notes.find(note => note.path === from)?.id ?? libraryFileId(from))
  if (!input.wiki) {
    const resolved = relativePath(from, path)
    if (!resolved) return
    const note = notes.find(note => note.path === resolved)
    return note ? target(note.id) : markdownFile(resolved) ? target(libraryFileId(resolved)) : undefined
  }
  const local = relativePath(from, path), rooted = relativePath('root.md', path)
  if (!local && !rooted) return
  const withoutExtension = (value: string) => value.replace(/\.(?:md|markdown)$/i, '')
  if (/^\.\.?\//.test(path)) {
    const candidates = local ? notes.filter(note => withoutExtension(note.path) === withoutExtension(local)) : []
    if (candidates.length > 1) throw new Error(unavailable)
    return candidates[0] ? target(candidates[0].id) : undefined
  }
  const options = new Set([local, rooted].filter((value): value is string => !!value).map(withoutExtension))
  let candidates = notes.filter(note => options.has(withoutExtension(note.path)))
  if (!candidates.length && !path.includes('/')) candidates = notes.filter(note => withoutExtension(note.path.split('/').at(-1)!) === withoutExtension(path))
  if (!candidates.length && !path.includes('/')) candidates = notes.filter(note => note.title === path)
  if (candidates.length > 1) throw new Error(unavailable)
  return candidates[0] ? target(candidates[0].id) : undefined
}

export function resolveLibraryReference(input: LibraryLinkRequest, notes: readonly NoteSummary[]): ResolvedLibraryLink {
  const target = libraryReference(input, notes), summary = target && notes.find(note => note.id === target.documentId)
  if (!target || !summary) throw new Error(unavailable)
  return { ...target, summary }
}

/** A proposed filename, never evidence that it is absent. The Host checks the
 * complete catalog, Trash, policy and exact destination before offering creation. */
export function missingMarkdownDestination(input: LibraryLinkRequest): string | undefined {
  validateLibraryLink(input)
  if (parseDocumentLink(input.href) || /^[a-z][a-z\d+.-]*:/i.test(input.href)) return
  let path = input.href.split('#')[0]!
  try { if (!input.wiki) path = decodeURIComponent(path) } catch { return }
  if (!path || /[\[\]|]/.test(path)) return
  if (input.wiki && !/\.[^/]+$/.test(path)) path += '.md'
  return markdownFile(path) ? relativePath(relativePath('root.md', input.from)!, path) : undefined
}

export function markdownLinkHref(from: string, note: NoteSummary, blockId?: string) {
  const path = libraryFilePath(note.id)
  let href = documentLink({ documentId: note.id, blockId })
  if (path) {
    const base = (relativePath('root.md', from) ?? from).split('/').slice(0, -1), destination = path.split('/')
    while (base.length && destination.length && base[0] === destination[0]) { base.shift(); destination.shift() }
    href = [...base.map(() => '..'), ...destination.map(part => encodeURIComponent(part).replace(/[!'()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase()))].join('/')
      + (blockId ? '#' + encodeURIComponent(blockId) : '')
  }
  return href
}
export function markdownLinkText(from: string, note: NoteSummary) {
  return '[' + note.title.replace(/[\\\[\]]/g, '\\$&') + '](' + markdownLinkHref(from, note) + ')'
}

/** Offsets point into this exact source; presentation never rewrites its headings or IDs. */
export interface MarkdownAnchor { anchor: string; title?: string; from: number; to: number; contentFrom?: number; markerFrom?: number; markerTo?: number }

/** Enumerate the same identities used by navigation. Transfer planning uses
 * source positions, not guessed heading text, to follow duplicate headings. */
export function markdownAnchors(source: string, root = markdownTree(source)): MarkdownAnchor[] {
  const counts = new Map<string, number>(), result: MarkdownAnchor[] = []
  const contentStart = (node: MarkdownNode): number | undefined => {
    if (node.children?.length) return contentStart(node.children[0]!)
    const from = node.position?.start.offset
    return from === undefined ? undefined : from + (node.type === 'inlineCode' ? /^`+/.exec(source.slice(from))?.[0].length ?? 0 : 0)
  }
  const visit = (node: MarkdownNode, previous?: MarkdownNode) => {
    const from = node.position?.start.offset, to = node.position?.end.offset
    const titleText = plain(node), candidate = ['heading', 'paragraph'].includes(node.type) && /(?:^|\s)\^([\w-]+)\s*$/.exec(titleText)
    const raw = from !== undefined && to !== undefined ? /\^([\w-]+)\s*$/.exec(source.slice(from, to)) : undefined
    const escaped = raw && from !== undefined && (/\\+$/.exec(source.slice(from, from + raw.index))?.[0].length ?? 0) % 2
    const marker = candidate && raw && !escaped && raw[1] === candidate[1] ? candidate : undefined
    if (from !== undefined && to !== undefined && node.type === 'heading') {
      const title = marker ? titleText.slice(0, marker.index).trimEnd() : titleText, base = title.toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '').replace(/\s/g, '-'), count = counts.get(base) ?? 0
      counts.set(base, count + 1); result.push({ anchor: base + (count ? '-' + count : ''), title, from, to, contentFrom: contentStart(node) ?? from })
    }
    if (marker && from !== undefined && to !== undefined) {
      if (raw && raw[1] === marker[1]) {
        const standalone = titleText.trim() === '^' + marker[1] && previous?.type !== 'definition'
        result.push({ anchor: '^' + marker[1], from: standalone ? previous?.position?.start.offset ?? from : from, to,
          markerFrom: from + raw.index, markerTo: from + raw.index + marker[1]!.length + 1 })
      }
    }
    if (!['code', 'inlineCode', 'html'].includes(node.type)) node.children?.forEach((child, index, rows) => visit(child, rows[index - 1]))
  }
  visit(root)
  return result
}

export function markdownAnchor(source: string, anchor: string, content = false): number | undefined {
  const entries = markdownAnchors(source)
  const entry = entries.find(row => row.anchor === anchor) ?? (anchor.startsWith('^') ? undefined : entries.find(row => row.title?.toLocaleLowerCase() === anchor.toLocaleLowerCase()))
  return content ? entry?.contentFrom ?? entry?.from : entry?.from
}
