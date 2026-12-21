import type { DocumentBlock, Json, NoteDocument } from '../shared/document.js'
import { documentLink } from '../shared/document-links.js'

/** Stage only actual HTML destinations. Temporary text survives the maintained
 * HTML parser and is removed before publication, including inside table cells. */
export function stageImportAnchors(body: HTMLElement) {
  const prefix = 'ROVEANCHOR' + crypto.randomUUID().replaceAll('-', '') + 'X'
  const anchors = new Map<string, string>()
  for (const element of body.querySelectorAll('[id], a[name]')) {
    const name = element.id || element.getAttribute('name')!
    if (!name || anchors.has(name)) continue
    const token = prefix + anchors.size + 'Z'
    anchors.set(name, token)
    const target = element.matches('li, td, th, div') ? element.querySelector('p, h1, h2, h3, h4, h5, h6') ?? element : element
    target.prepend(body.ownerDocument.createTextNode(token))
  }
  return (note: NoteDocument, warnings: Set<string>) => {
    const destinations = new Map<string, string>(), tokens = new Map([...anchors].map(([name, token]) => [token, name]))
    const pattern = new RegExp(prefix + '\\d+Z', 'g')
    const visit = (blocks: DocumentBlock[]) => {
      for (const block of blocks) {
        const strip = (value: Json): Json => {
          if (Array.isArray(value)) return value.map(strip).filter(item => !(item && typeof item === 'object' && !Array.isArray(item) && item.type === 'text' && item.text === ''))
          if (!value || typeof value !== 'object') return value
          if (value.type === 'text' && typeof value.text === 'string') return { ...value, text: value.text.replace(pattern, token => {
            const name = tokens.get(token); if (name) destinations.set(name, block.id)
            return ''
          }) }
          return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, strip(item)]))
        }
        if (block.content) block.content = strip(block.content)
        if (block.children) visit(block.children)
      }
    }
    visit(note.blocks)
    // Empty standalone bookmarks belong to the following content, when present.
    const compact = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.filter((block, index) => {
      if (block.children) block.children = compact(block.children)
      if (block.type !== 'paragraph' || !Array.isArray(block.content) || block.content.length || block.children?.length) return true
      const names = [...destinations].filter(([, id]) => id === block.id).map(([name]) => name)
      const next = blocks[index + 1]
      if (!names.length || !next) return true
      for (const name of names) destinations.set(name, next.id)
      return false
    })
    note.blocks = compact(note.blocks)
    const links = (value: Json): Json => {
      if (Array.isArray(value)) return value.flatMap(item => {
        const result = links(item)
        return item && typeof item === 'object' && !Array.isArray(item) && item.type === 'link' && Array.isArray(result) ? result : [result]
      })
      if (!value || typeof value !== 'object') return value
      if (value.type === 'link' && typeof value.href === 'string' && value.href.startsWith('#')) {
        let name = value.href.slice(1); try { name = decodeURIComponent(name) } catch {}
        const blockId = destinations.get(name)
        if (blockId) return { ...value, href: documentLink({ documentId: note.id, blockId }) }
        warnings.add('Some Word bookmarks could not be converted. Their linked text is retained without a destination.')
        return value.content ?? []
      }
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, links(item)]))
    }
    const rewrite = (blocks: DocumentBlock[]) => { for (const block of blocks) {
      if (block.content) block.content = links(block.content)
      if (block.children) rewrite(block.children)
    } }
    rewrite(note.blocks)
  }
}
