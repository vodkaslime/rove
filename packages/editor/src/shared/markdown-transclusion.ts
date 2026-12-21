import { documentLink, parseDocumentLink } from './document-links.js'
import { createContentReference, referenceBlocks, resolveContentReference, type ReferenceIssue } from './document-embed.js'
import { markdownPassage, markdownReferences, markdownTree, type LibraryLinkRequest, type MarkdownNode, type MarkdownReference, type ResolvedLibraryLink } from './markdown-links.js'
import { libraryFileId, libraryFilePath, markdownFile } from './markdown-library.js'
import { workspaceReference } from './source-files.js'
import { markdownResources, resourceUrl, type MarkdownResource } from './markdown-resources.js'
import type { DocumentBlock, Json, NoteRecord } from './document.js'
import { attachmentMediaType } from './media.js'
import { inlineImage, inlineImageType, type InlineImageProps } from './document-inline-images.js'

export interface MarkdownTransclusionReader {
  resolve(input: LibraryLinkRequest): Promise<ResolvedLibraryLink>;
  markdown(path: string): Promise<{ text: string; version: string }>;
  native(id: string): Promise<NoteRecord>;
  parse(source: string, context?: { path: string; from: number; to: number; root: boolean }): DocumentBlock[];
}
export interface MarkdownTransclusion { target: ResolvedLibraryLink; blocks: DocumentBlock[]; issues: { kind: ReferenceIssue; href: string }[] }

/** Bounded display/copy resolution. Ordinary .md files retain their authored
 * reference syntax; this reader never persists the resulting block data.
 * Explicit copy callers own version checks and managed attachment imports.
 */
export async function resolveMarkdownTransclusion(input: LibraryLinkRequest, reader: MarkdownTransclusionReader, options: { copyResources?: boolean } = {}): Promise<MarkdownTransclusion> {
  const issues: MarkdownTransclusion['issues'] = [], resolved = new Map<string, Promise<ResolvedLibraryLink>>(), files = new Map<string, Promise<{ text: string; version: string }>>()
  let count = 0
  const resolve = (link: LibraryLinkRequest) => {
    const key = JSON.stringify(link)
    let request = resolved.get(key)
    if (!request) {
      if (resolved.size >= 64) throw new Error('Too many embedded document sources.')
      request = reader.resolve(link); resolved.set(key, request)
    }
    return request
  }
  const raw = (text: string): DocumentBlock[] => [{ id: crypto.randomUUID(), type: 'paragraph', content: [{ type: 'text', text, styles: {} }] }]
  const load = async (link: LibraryLinkRequest, ancestors: Set<string>, depth: number): Promise<MarkdownTransclusion> => {
    const target = await resolve(link), key = documentLink(target)
    if (depth > 8 || count >= 1000) { issues.push({ kind: 'limit', href: link.href }); return { target, blocks: budget(raw(link.href)), issues } }
    if (ancestors.has(key)) { issues.push({ kind: 'cycle', href: link.href }); return { target, blocks: budget(raw(link.href)), issues } }
    const next = new Set(ancestors).add(key), path = libraryFilePath(target.documentId)
    if (!path) {
      const record = await reader.native(target.documentId)
      let scope: 'document' | 'section' | 'block' = target.blockId ? 'block' : 'document'
      if (target.blockId && referenceBlocks(record, target, 'block')[0]?.type === 'heading') scope = 'section'
      const reference = createContentReference(record, target, scope)
      const result = await resolveContentReference(reference, reader.native, libraryFileId(input.from))
      for (const kind of result.issues) issues.push({ kind, href: link.href })
      return { target, blocks: budget(result.blocks), issues }
    }
    let pending = files.get(path)
    if (!pending) { pending = reader.markdown(path); files.set(path, pending) }
    const file = await pending, passage = markdownPassage(file.text, target.blockId)
    let source = passage.text
    if (target.blockId?.startsWith('^')) source = source.replace(/\s+\^[\w-]+\s*$/, '')
    // Reference-style links and media may be defined outside the selected
    // passage. Carry their original definitions into the display parser only.
    if (target.blockId) {
      const definitions = new Map<string, string>()
      const visit = (node: MarkdownNode) => {
        if (node.type === 'definition' && node.identifier && node.position && !definitions.has(node.identifier.toLowerCase()))
          definitions.set(node.identifier.toLowerCase(), file.text.slice(node.position.start.offset, node.position.end.offset))
        node.children?.forEach(visit)
      }
      visit(markdownTree(file.text))
      source = [...definitions.values()].join('\n') + '\n\n' + source
    }
    const references = markdownReferences(source), replacements = new Map<string, MarkdownReference>(), media = new Map<string, MarkdownResource>()
    const edits: { from: number; to: number; text: string }[] = []
    // BlockNote's Markdown importer treats reference definitions as prose.
    // Resolve their suffixes before removing definitions from this display copy.
    const normalize = (node: MarkdownNode) => {
      if (node.type === 'definition' && node.position) edits.push({ from: node.position.start.offset!, to: node.position.end.offset!, text: '' })
      if (node.type === 'linkReference' && node.position) {
        const reference = references.find(ref => ref.from === node.position!.start.offset), end = node.children?.at(-1)?.position?.end.offset
        if (reference && end !== undefined) edits.push({ from: end, to: node.position.end.offset!, text: '](<' + reference.href.replace(/</g, '%3C').replace(/>/g, '%3E') + '>)' })
      }
      node.children?.forEach(normalize)
    }
    normalize(markdownTree(source))
    for (const resource of markdownResources(path, source)) {
      if (!resource.image) continue
      const token = 'rove-preview:' + crypto.randomUUID()
      media.set(token, resource)
      edits.push({ from: resource.from, to: resource.to, text: '![' + resource.alt.replace(/[\\\[\]]/g, '\\$&') + '](' + token + ')' })
    }
    for (const reference of references) {
      if (reference.embed) {
        const token = 'ROVEREFERENCE' + crypto.randomUUID().replaceAll('-', '')
        replacements.set(token, reference); edits.push({ from: reference.from, to: reference.to, text: '\n\n' + token + '\n\n' })
      } else if (reference.wiki) {
        try {
          const linked = await resolve({ from: path, href: reference.href, wiki: true })
          const label = reference.sourceText.slice(2, -2).split('|').at(-1)!.replace(/[\\\[\]]/g, '\\$&')
          edits.push({ from: reference.from, to: reference.to, text: '[' + label + '](' + documentLink(linked) + ')' })
        } catch { /* Retain an unresolved authored link as readable source. */ }
      }
    }
    for (const edit of edits.sort((a, b) => b.from - a.from)) source = source.slice(0, edit.from) + edit.text + source.slice(edit.to)
    const parsed = reader.parse(source, { path, from: passage.from, to: passage.to, root: depth === 0 })
    const mapInline = async (value: Json): Promise<Json> => {
      if (Array.isArray(value)) return Promise.all(value.map(mapInline))
      if (!value || typeof value !== 'object') return value
      const output = { ...value }
      if (value.type === inlineImageType) {
        const props = value.props as unknown as InlineImageProps, original = media.get(props.url), local = original?.path ?? workspaceReference(path, props.url)
        let href = props.href
        if (href) {
          const mapped = await mapInline({ type: 'link', href }); href = (mapped as { href: string }).href
        }
        if (local && attachmentMediaType(local, '').startsWith('image/')) return inlineImage({ ...props, url: resourceUrl(local), href,
          ...(original ? { alt: original.alt, caption: original.title ?? '', width: original.width ?? 0, height: original.height ?? 0 } : {}) })
        if (props.url.startsWith('rove-asset:') || props.url.startsWith('rove-file:')) return inlineImage({ ...props, href })
        const content = [{ type: 'text', text: props.alt || props.caption || props.url, styles: {} }]
        return local || options.copyResources && /^https?:\/\//i.test(props.url)
          ? { type: 'link', href: local ? resourceUrl(local) : props.url, content } : content[0]!
      }
      if (value.type === 'link' && typeof value.href === 'string' && !parseDocumentLink(value.href)) {
        const local = workspaceReference(path, value.href)
        if (value.href.startsWith('#') || local && (markdownFile(local) || local.endsWith('.rove.json'))) {
          try { output.href = documentLink(await resolve({ from: path, href: value.href })) } catch { /* Keep broken link text discoverable. */ }
        } else if (local) output.href = options.copyResources ? resourceUrl(local) : documentLink({ documentId: libraryFileId(local) })
      }
      if (output.content) output.content = await mapInline(output.content)
      if (output.rows) output.rows = await mapInline(output.rows)
      if (output.cells) output.cells = await mapInline(output.cells)
      return output
    }
    const convert = async (rows: DocumentBlock[]): Promise<DocumentBlock[]> => {
      const output: DocumentBlock[] = []
      for (const block of rows) {
        if (count >= 1000) { issues.push({ kind: 'limit', href: link.href }); break }
        const value = Array.isArray(block.content) && block.content.length === 1 ? block.content[0] : undefined
        const token = value && typeof value === 'object' && !Array.isArray(value) && typeof value.text === 'string' ? replacements.get(value.text) : undefined
        if (token) {
          // The parsed wrapper can own an authored block target. Expanding its
          // reading copy must retain that identity on the first output block.
          const append = (rows: DocumentBlock[]) => output.push(...(rows.length ? rows : budget(raw(''))).map((row, index) => index ? row : { ...row, id: block.id }))
          try { append((await load({ from: path, href: token.href, wiki: token.wiki }, next, depth + 1)).blocks) }
          catch (error) { issues.push({ kind: error instanceof Error && error.message === 'Too many embedded document sources.' ? 'limit' : 'missing', href: token.href }); append(budget(raw(token.sourceText))) }
          continue
        }
        count++
        const props = { ...block.props }
        let type = block.type
        if (typeof props.url === 'string') {
          const original = media.get(props.url), local = original?.path ?? workspaceReference(path, props.url)
          if (local) {
            props.url = resourceUrl(local)
            if (type === 'image') {
              const mime = attachmentMediaType(local, '')
              type = mime.startsWith('audio/') ? 'audio' : mime.startsWith('video/') ? 'video' : mime.startsWith('image/') ? 'image' : 'file'
              props.name = original?.name ?? local.split('/').at(-1)!
              if (original) {
                props.alt = original.alt
                if (original.title) props.caption = original.title
                if (original.width) props.previewWidth = original.width
              }
            }
          }
          else if (props.url && !props.url.startsWith('rove-asset:') && !props.url.startsWith('rove-file:')) {
            // Ordinary Markdown previews do not fetch remote media implicitly.
            output.push(...(options.copyResources && /^https?:\/\//i.test(props.url)
              ? [{ id: block.id, type: 'paragraph', content: [{ type: 'link', href: props.url, content: [{ type: 'text', text: String(props.name || props.caption || props.url), styles: {} }] }] }]
              : raw(String(props.name || props.caption || props.url)).map(row => ({ ...row, id: block.id })))); continue
          }
        }
        output.push({ ...block, type, props, ...(block.content !== undefined ? { content: await mapInline(block.content) } : {}), ...(block.children ? { children: await convert(block.children) } : {}) })
      }
      return output
    }
    return { target, blocks: await convert(parsed), issues }
  }
  const budget = (rows: DocumentBlock[]): DocumentBlock[] => {
    const result: DocumentBlock[] = []
    for (const block of rows) {
      if (++count > 1000) { issues.push({ kind: 'limit', href: input.href }); break }
      result.push({ ...block, ...(block.children ? { children: budget(block.children) } : {}) })
    }
    return result
  }
  const result = await load(input, new Set([documentLink({ documentId: libraryFileId(input.from) })]), 0)
  result.issues = [...new Map(issues.map(issue => [issue.kind + ':' + issue.href, issue])).values()]
  return result
}
