import { readMarkdownComments } from '../shared/markdown-comments.js'
import { markdownContainerLine } from '../shared/markdown-container-insertion.js'
import { outdentMarkdownPassage } from '../shared/markdown-indentation.js'
import { parseMarkdownWebCard } from '../shared/markdown-web.js'
import { BlockNoteEditor, markdownToHTML } from '@blocknote/core'
import DOMPurify from 'dompurify'
import { splitParagraphImages } from './document-html.js'
import { documentSchema } from './document-blocks.js'
import { markdownTree, markdownAnchors } from '../shared/markdown-links.js'
import { prepareTechnicalMarkdown } from '../shared/document-technical.js'
import type { DocumentBlock, Json } from '../shared/document.js'
import { parseDocumentLink } from '../shared/document-links.js'
import { rewriteMarkdownDestinations } from '../shared/markdown-relocation.js'
import { importMarkdownTableLayout } from './markdown-table-layout.js'
import { prepareTableImages } from './document-inline-images.js'

/** The maintained parser is used only for display. Protect media URLs before any
 * HTML DOM is created, and show raw HTML as code instead of executing embeds.
 */
export function parseMarkdownReference(source: string, options: { preserveMarkers?: boolean } = {}): DocumentBlock[] {
  // Normalize only this disposable display/conversion input. The original
  // block importer otherwise treats CRLF list items as literal paragraphs.
  const discussion = readMarkdownComments(source)
  if (discussion.region) source = source.slice(0, discussion.region.from) + source.slice(discussion.region.to)
  source = source.replace(/\r\n/g, '\n')
  if (!options.preserveMarkers) for (const marker of markdownAnchors(source).filter(row => row.markerFrom !== undefined).sort((a, b) => b.markerFrom! - a.markerFrom!)) {
    source = source.slice(0, marker.markerFrom) + source.slice(marker.markerTo)
  }
  // The maintained block importer accepts inline links but not all CommonMark
  // reference definitions or backslash escapes. Normalize parsed syntax only;
  // code, metadata and the original file bytes remain outside this display path.
  const root = markdownTree(source), definitions = new Map<string, { url: string; title?: string }>()
  const walk = (node: ReturnType<typeof markdownTree>, visit: (node: ReturnType<typeof markdownTree>) => void) => { visit(node); node.children?.forEach(child => walk(child, visit)) }
  walk(root, node => { if (node.type === 'definition' && node.identifier && node.url && !definitions.has(node.identifier)) definitions.set(node.identifier, { url: node.url, title: node.title }) })
  const references: { from: number; to: number; text: string }[] = []
  const inline = (node: ReturnType<typeof markdownTree>) => {
    const from = node.position?.start.offset, to = node.position?.end.offset
    const target = node.identifier && definitions.get(node.identifier)
    if (from !== undefined && to !== undefined && target && ['linkReference', 'imageReference', 'definition'].includes(node.type)) {
      const start = node.children?.[0]?.position?.start.offset, end = node.children?.at(-1)?.position?.end.offset
      const label = start !== undefined && end !== undefined ? source.slice(start, end) : (node.alt ?? '').replace(/[\\[\]]/g, '\\$&')
      const url = target.url.replace(/[\s()<>]/g, character => encodeURIComponent(character).replace(/[()]/g, value => '%' + value.charCodeAt(0).toString(16)))
      const title = target.title ? ' "' + target.title.replace(/[\\"]/g, '\\$&') + '"' : ''
      references.push({ from, to, text: node.type === 'definition' ? '' : (node.type === 'imageReference' ? '!' : '') + '[' + label + '](' + url + title + ')' })
    } else node.children?.forEach(inline)
  }
  inline(root)
  for (const edit of references.sort((a, b) => b.from - a.from)) source = source.slice(0, edit.from) + edit.text + source.slice(edit.to)
  const literals = new Map<string, string>(), escapes: { from: number; to: number; text: string }[] = []
  walk(markdownTree(source), node => {
    const from = node.position?.start.offset, to = node.position?.end.offset
    if (node.type !== 'text' || from === undefined || to === undefined) return
    for (const match of source.slice(from, to).matchAll(/\\([!-/:-@\[-`{-~])/g)) {
      const token = 'ROVELITERAL' + crypto.randomUUID().replaceAll('-', '')
      literals.set(token, match[1]!); escapes.push({ from: from + match.index!, to: from + match.index! + match[0].length, text: token })
    }
  })
  for (const edit of escapes.sort((a, b) => b.from - a.from)) source = source.slice(0, edit.from) + edit.text + source.slice(edit.to)
  const htmlEdits: { from: number; to: number; text: string }[] = [], webCards = new Map<string, DocumentBlock>()
  const visit = (node: ReturnType<typeof markdownTree>) => {
    if (node.type === 'html' && node.position?.start.offset !== undefined && node.position.end.offset !== undefined) {
      const card = parseMarkdownWebCard(outdentMarkdownPassage(source, node.position.start.offset, source.slice(node.position.start.offset, node.position.end.offset)))
      if (card) {
        const token = 'ROVEWEB' + crypto.randomUUID().replaceAll('-', '')
        webCards.set(token, { id: crypto.randomUUID(), type: 'webLink', props: { ...card } })
        htmlEdits.push({ from: node.position.start.offset, to: node.position.end.offset, text: markdownContainerLine(source, node.position.start.offset) ? token : '\n\n' + token + '\n\n' }); return
      }
      const text = source.slice(node.position.start.offset, node.position.end.offset), fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(match => match[0].length + 1)))
      htmlEdits.push({ from: node.position.start.offset, to: node.position.end.offset, text: '\n\n' + fence + 'html\n' + text + '\n' + fence + '\n\n' })
    } else node.children?.forEach(visit)
  }
  visit(markdownTree(source))
  for (const edit of htmlEdits.sort((a, b) => b.from - a.from)) source = source.slice(0, edit.from) + edit.text + source.slice(edit.to)
  source = source.replace(/^\ufeff/, '').replace(/^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)(?:\r?\n|$)/, '')
  // Both HTML sanitization and the upstream parser reject custom schemes.
  // Carry validated workspace links through inert anchors, leaving every other
  // protocol subject to the original sanitizer and never touching code spans.
  const links = new Map<string, string>()
  source = rewriteMarkdownDestinations(source, href => {
    if (!parseDocumentLink(href)) return
    const token = 'https://rove-link.invalid/' + crypto.randomUUID()
    links.set(token, href); return token
  }).text
  const prepared = prepareTechnicalMarkdown(source), urls = new Map<string, string>()
  const prefix = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7#rove-' + crypto.randomUUID()
  const html = markdownToHTML(prepared.source).replace(/\b(src|poster|srcset)\s*=\s*"([^"]*)"/gi, (_match, attribute: string, value: string) => {
    if (attribute.toLowerCase() === 'srcset') return ''
    const token = prefix + '-' + urls.size, decoder = document.createElement('textarea'); decoder.innerHTML = value; urls.set(token, decoder.value)
    return attribute + '="' + token + '"'
  })
  const container = document.createElement('div'); container.innerHTML = DOMPurify.sanitize(html)
  importMarkdownTableLayout(container, prepared.source)
  prepareTableImages(container)
  splitParagraphImages(container)
  const schema = documentSchema(), editor = BlockNoteEditor.create({ schema })
  try {
    // Upstream's inline quote node flattens whole nested quotes, including
    // tables, technical tokens and paragraph identities. Let the same parser
    // read each quote's children and restore an ordinary nested block tree.
    const parse = (container: HTMLElement): DocumentBlock[] => {
      const quotes = new Map<string, DocumentBlock[]>()
      for (const quote of [...container.querySelectorAll('blockquote')].filter(node => !node.parentElement?.closest('blockquote'))) {
        const token = 'ROVEQUOTE' + crypto.randomUUID().replaceAll('-', ''), body = document.createElement('div')
        body.append(...quote.childNodes); quotes.set(token, parse(body))
        const placeholder = document.createElement('p'); placeholder.textContent = token; quote.replaceWith(placeholder)
      }
      const restore = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.map(block => {
        const content = Array.isArray(block.content) && block.content.length === 1 ? block.content[0] : undefined
        const token = content && typeof content === 'object' && !Array.isArray(content) ? content.text : undefined
        const webCard = typeof token === 'string' && webCards.get(token)
        if (webCard && block.type === 'paragraph') return { ...webCard, id: block.id }
        if (webCard && ['bulletListItem', 'numberedListItem', 'checkListItem'].includes(block.type)) return {
          ...block, content: [], children: [webCard, ...restore(block.children ?? [])],
        }
        const children = typeof token === 'string' ? quotes.get(token) : undefined
        // A leading quote placeholder may become an item's inline paragraph.
        // Restore the quote inside that item, retaining its marker and siblings.
        if (children && ['bulletListItem', 'numberedListItem', 'checkListItem'].includes(block.type)) return {
          ...block, content: [], children: [{ id: crypto.randomUUID(), type: 'quote', content: [], children }, ...restore(block.children ?? [])],
        }
        return children ? { id: block.id, type: 'quote', content: [], children }
          : { ...block, ...(block.children ? { children: restore(block.children) } : {}) }
      })
      return restore(editor.tryParseHTMLToBlocks(container.innerHTML) as unknown as DocumentBlock[])
    }
    const blocks = prepared.restore(parse(container))
    const restoreLiterals = (value: string) => { for (const [token, literal] of literals) value = value.split(token).join(literal); return value }
    const restore = (value: Json): Json => typeof value === 'string' ? urls.get(value) ?? links.get(value) ?? restoreLiterals(value) : Array.isArray(value) ? value.map(restore)
      : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, restore(item)])) : value
    return restore(JSON.parse(JSON.stringify(blocks))) as unknown as DocumentBlock[]
  } finally { editor.unmount() }
}

