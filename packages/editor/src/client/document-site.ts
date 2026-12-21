import DOMPurify from 'dompurify'
import { bundleCatalog, bundleSummary, type DocumentBundle } from '../shared/document-bundle.js'
import { validateDocument, type DocumentBlock, type NoteDocument } from '../shared/document.js'
import { documentLink, parseDocumentLink } from '../shared/document-links.js'
import { resolveLibraryReference, markdownAnchors } from '../shared/markdown-links.js'
import { resolveMarkdownTransclusion } from '../shared/markdown-transclusion.js'
import { libraryFilePath } from '../shared/markdown-library.js'
import { documentAsset } from '../shared/media.js'
import { referenceSnapshotBlocks, referenceBlockType } from '../shared/document-embed.js'
import { MAX_TRANSFER_BYTES } from '../shared/document-portability.js'
import { rewriteNativeReferences } from '../shared/document-link-rewrite.js'
import { markdownExportCancelled } from '../shared/markdown-export.js'
import type { ReadingSite, ReadingPage } from '../shared/document-site.js'
import { parseMarkdownReference } from './markdown-parse.js'
import { importedTransferTargets } from './content-transfer-conversion.js'
import { renderDocumentFile } from './document-transfer.js'

const walk = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.flatMap(block => [block, ...walk(block.children ?? [])])
const unavailable = 'Some reading website links could not retain their targets.'
const now = '2026-12-15T00:00:00Z'
interface CapturedPage { path: string; file: string; document: NoteDocument; anchors: Map<string, string>; targets: Map<string, string> }

/** Static snapshots retain content without borrowing the live page's block IDs.
 * The authored wrapper and its children remain page link targets. */
function nativeBlocks(blocks: DocumentBlock[]): DocumentBlock[] {
  const copyIds = (rows: DocumentBlock[]): DocumentBlock[] => rows.map(block => ({ ...block, id: crypto.randomUUID(), ...(block.children ? { children: copyIds(block.children) } : {}) }))
  return blocks.flatMap(block => {
    if (block.type !== referenceBlockType) return [{ ...block, ...(block.children ? { children: nativeBlocks(block.children) } : {}) }]
    const { children, ...reference } = block
    // Captured snapshot IDs are copies, while authored children below the
    // reference still belong to this document and retain their link targets.
    return [...referenceSnapshotBlocks([reference]).map((row, index) => index ? copyIds([row])[0]! : row), ...nativeBlocks(children ?? [])]
  })
}

export async function prepareReadingSite(bundle: DocumentBundle, signal: AbortSignal): Promise<ReadingSite> {
  const summaries = bundleCatalog(bundle), byPath = new Map(bundle.notes.map(note => [note.path, note])), pages: CapturedPage[] = []
  const warnings = new Set<string>([
    'This website contains reading copies and their local attachments. Original files, properties and discussions are not included.',
    'Anyone with these exported files can read them. The website has no password or remote revocation.',
    'Custom blocks use static fallbacks. Raw HTML stays readable code; remote media remains a link.',
  ])
  const check = () => { if (signal.aborted) throw new Error(markdownExportCancelled) }
  const ordered = [byPath.get(bundle.root)!, ...bundle.notes.filter(note => note.path !== bundle.root)]
  for (const [index, note] of ordered.entries()) {
    check()
    const summary = bundleSummary(note), targets = new Map<string, string>()
    let document: NoteDocument
    if (note.kind === 'document') {
      const original = validateDocument(JSON.parse(note.source))
      // The publication model deliberately contains only visible content.
      document = { format: 'rove-document', schemaVersion: 1, id: original.id, title: original.title, createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: nativeBlocks(original.blocks) }
      for (const block of walk(original.blocks)) targets.set(block.id, block.id)
    } else {
      const resolved = await resolveMarkdownTransclusion({ from: '.rove/reading-site.md', href: documentLink({ documentId: summary.id }) }, {
        resolve: async input => { check(); return resolveLibraryReference(input, summaries) },
        markdown: async path => {
          check(); const value = byPath.get(path)
          if (!value || value.kind !== 'markdown') throw new Error(unavailable)
          return { text: value.source, version: 'captured-website' }
        },
        native: async id => {
          check(); const value = bundle.notes.find(note => note.kind === 'document' && bundleSummary(note).id === id)
          if (!value) throw new Error(unavailable)
          return { path: value.path, document: validateDocument(JSON.parse(value.source)), version: 'captured-website' }
        },
        parse: (source, context) => {
          const blocks = parseMarkdownReference(source, { preserveMarkers: !!context?.root })
          if (!context?.root) return blocks
          const mapped = importedTransferTargets(blocks, note.source, { from: context.from, to: context.to })
          for (const anchor of mapped.anchors) targets.set(anchor.source, anchor.target)
          return mapped.blocks
        },
      }, { copyResources: true })
      if (resolved.issues.some(issue => issue.kind === 'limit')) throw new Error('The reading copy exceeds the reference expansion limit. Export the original Markdown package instead.')
      if (resolved.issues.length) warnings.add('Some embedded passages are unavailable. Their references are retained.')
      document = { format: 'rove-document', schemaVersion: 1, id: summary.id, title: summary.title, createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: resolved.blocks }
    }
    // Keep remote media explicit; opening a static copy must not fetch it.
    const visible = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.map(block => {
      if (['image', 'audio', 'video', 'file'].includes(block.type) && typeof block.props?.url === 'string' && /^https?:\/\//i.test(block.props.url)) {
        return { id: block.id, type: 'paragraph', content: [{ type: 'link', href: block.props.url, content: [{ type: 'text', text: String(block.props.caption || block.props.name || block.props.url), styles: {} }] }], ...(block.children ? { children: visible(block.children) } : {}) }
      }
      return { ...block, ...(block.children ? { children: visible(block.children) } : {}) }
    })
    document.blocks = visible(document.blocks)
    const anchors = new Map<string, string>()
    for (const id of new Set(targets.values())) anchors.set(id, 'passage-' + anchors.size)
    pages.push({ path: note.path, file: index ? 'note-' + index + '.html' : 'index.html', document, anchors, targets })
  }
  const byId = new Map(pages.map(page => [page.document.id, page])), assets = new Map<string, Uint8Array>(), assetPaths = new Map<string, string>()
  for (const path of bundle.assets.keys()) {
    const extension = /\.([a-z\d]{1,12})$/i.exec(path)?.[1]?.toLowerCase()
    assetPaths.set(path, 'assets/file-' + assetPaths.size + (extension ? '.' + extension : ''))
  }
  const result: ReadingPage[] = [], navigation = new Map<string, { ids: Set<string>; links: string[] }>()
  let size = 0
  for (const page of pages) {
    check()
    const replacements = new Map<string, string>()
    const url = (value: string): string | undefined => {
      const local = documentAsset(value)
      if (local) { const path = assetPaths.get(local.path); if (!path) throw new Error('Invalid or missing packaged attachment.'); return path }
      const link = parseDocumentLink(value)
      if (!link) return
      const target = byId.get(link.documentId), attachment = libraryFilePath(link.documentId)
      // Workspace files and Markdown pages share the rove-file scheme. Resolve
      // page identities before treating a file reference as an attachment.
      if (!target && attachment && assetPaths.has(attachment)) return assetPaths.get(attachment)! + (link.blockId ? '#' + encodeURIComponent(link.blockId) : '')
      if (!target) throw new Error(unavailable)
      if (!link.blockId) return target.file
      const original = byPath.get(target.path)!
      const key = original.kind === 'markdown' ? markdownAnchors(original.source).find(row => row.anchor === link.blockId)?.anchor
        ?? markdownAnchors(original.source).find(row => row.title?.toLocaleLowerCase() === link.blockId!.toLocaleLowerCase())?.anchor : link.blockId
      const block = key && target.targets.get(key), anchor = block && target.anchors.get(block)
      if (!anchor) throw new Error(unavailable)
      return target.file + '#' + anchor
    }
    // Only authored links and visible media are destinations. Code samples and
    // opaque provider state can contain URL-shaped text without referring to it.
    const collect = (value: string) => { const replacement = url(value); if (replacement) replacements.set(value, replacement); return undefined }
    rewriteNativeReferences(page.document, collect)
    for (const block of walk(page.document.blocks)) if (['image', 'audio', 'video', 'file'].includes(block.type) && typeof block.props?.url === 'string') collect(block.props.url)
    const html = await renderDocumentFile(page.document, 'html', replacements, byPath.get(page.path)!.kind === 'document', page.anchors)
    check()
    const parsed = new DOMParser().parseFromString(html, 'text/html')
    for (const element of parsed.body.querySelectorAll('a[href]')) {
      const before = element.getAttribute('href')!, replacement = url(before)
      if (replacement) element.setAttribute('href', replacement)
      const href = element.getAttribute('href')!
      if (/^https?:\/\//i.test(href)) { element.setAttribute('rel', 'noopener noreferrer'); element.setAttribute('target', '_blank') }
      else if (/^(?:index|note-\d+)\.html(?:#.*)?$/.test(href)) { /* Checked local page target. */ }
      else if (/^assets\//.test(href)) element.setAttribute('download', '')
      else if (href.startsWith('#') && parsed.getElementById(decodeURIComponent(href.slice(1)))) { /* Static diagram targets. */ }
      else if (!/^(?:mailto:|tel:)/i.test(href)) throw new Error(unavailable)
    }
    const used = new Set<string>()
    for (const element of parsed.body.querySelectorAll('[src],[href]')) {
      for (const attribute of ['src', 'href']) {
        const value = element.getAttribute(attribute)
        if (value?.startsWith('assets/')) used.add(value.split('#')[0]!)
      }
    }
    for (const [path, output] of assetPaths) if (used.has(output) && !assets.has(output)) {
      const bytes = bundle.assets.get(path)!; size += bytes.length; assets.set(output, bytes)
    }
    // Keep preserved IDs, static technical markup and user-authored readable code.
    const body = DOMPurify.sanitize(parsed.body.innerHTML, { ADD_ATTR: ['target', 'download', 'controls'], FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'] })
    const textDocument = new DOMParser().parseFromString(body, 'text/html')
    navigation.set(page.file, {
      ids: new Set([...textDocument.querySelectorAll('[id]')].map(element => element.id)),
      links: [...textDocument.querySelectorAll('a[href]')].map(element => element.getAttribute('href')!),
    })
    for (const element of textDocument.querySelectorAll('style,script,template,[hidden],[aria-hidden="true"],annotation')) element.remove()
    for (const element of textDocument.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,pre,td,th,figcaption')) element.append(textDocument.createTextNode('\n'))
    const text = (textDocument.body.textContent ?? '').replace(/\s+/g, ' ').trim()
    const style = [...parsed.head.querySelectorAll('style')].map(node => node.textContent ?? '').join('\n')
    size += new TextEncoder().encode(body + text + style).length
    if (size > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
    result.push({ path: page.file, title: page.document.title, body, style, text })
    // Yield between documents so cancellation and module withdrawal remain live.
    await new Promise<void>(resolve => setTimeout(resolve, 0)); check()
  }
  // Check the final sanitized output, including links authored as relative HTML
  // paths. A serializer reporting an anchor is not proof that it survived.
  for (const [file, page] of navigation) for (const href of page.links) {
    const [path, fragment] = href.split('#')
    if (href.startsWith('assets/')) { if (!assets.has(path!)) throw new Error(unavailable); continue }
    if (!href.startsWith('#') && !/^(?:index|note-\d+)\.html$/.test(path!)) continue
    const target = navigation.get(path || file)
    if (!target || fragment && !target.ids.has(decodeURIComponent(fragment))) throw new Error(unavailable)
  }
  return { title: pages[0]!.document.title, pages: result, assets, warnings: [...warnings] }
}
