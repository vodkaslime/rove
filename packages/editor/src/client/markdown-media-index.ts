import type { EditorState, Text } from '@codemirror/state'
import { syntaxTree, syntaxTreeAvailable } from '@codemirror/language'
import { markdownReferences, markdownTree, markdownGfmTree, type MarkdownNode, type MarkdownReference } from '../shared/markdown-links.js'
import { markdownMediaResources, type MarkdownMediaResource } from '../shared/markdown-resources.js'

export interface MarkdownTableLink extends MarkdownReference { labelFrom: number; labelTo: number }
interface ParsedContext { images: Map<number, MarkdownMediaResource>; references: Map<number, MarkdownReference>; links: Map<number, MarkdownTableLink> }
const metadataEnds = new WeakMap<Text, number>()

/** A stable extension can serve independent documents and split panes. Never
 * let an incomplete parse inherit another buffer's reference definitions. */
export function markdownMediaIndexes() {
  const documents = new WeakMap<Text, Map<string, MarkdownMediaIndex>>()
  return (state: EditorState, path: string) => {
    let paths = documents.get(state.doc)
    if (!paths) documents.set(state.doc, paths = new Map())
    let index = paths.get(path)
    if (!index) paths.set(path, index = new MarkdownMediaIndex(path))
    return index
  }
}

/** Presentation must exclude the complete authored header, even when it is too
 * large for visual YAML property editing. Cache the existing delimiter grammar
 * per immutable buffer so caret/viewport changes do not rescan the source. */
export function markdownFrontmatterEnd(doc: Text): number {
  let end = metadataEnds.get(doc)
  if (end === undefined) {
    const opening = /^(?:\ufeff)?---[\t ]*\n/.exec(doc.sliceString(0, Math.min(doc.length, doc.line(1).to + 1)))
    const closing = opening ? /^(?:---|\.\.\.)[\t ]*(?:\n|$)/m.exec(doc.sliceString(opening[0].length)) : undefined
    end = opening && closing ? opening[0].length + closing.index + closing[0].length : 0
    metadataEnds.set(doc, end)
  }
  return end
}

/** Lezer supplies incremental structure; the shared Markdown parser decodes only
 * media fragments and changed definitions. Scrolling/selection never reparses a
 * whole document or serializes its source. */
export class MarkdownMediaIndex {
  private definitions = new Map<string, string>()
  private definitionText = ''
  private tree?: ReturnType<typeof syntaxTree>
  private doc?: EditorState['doc']
  private metadataEnd = 0
  private readonly cache = new Map<string, MarkdownMediaResource | undefined>()
  private readonly references = new Map<string, MarkdownReference | undefined>()
  private contextDoc?: EditorState['doc']
  private readonly contexts = new Map<string, ParsedContext & { offset: number }>()
  private readonly fragments = new Map<string, ParsedContext>()
  private fragmentSize = 0
  constructor(private readonly path: string) {}
  update(state: EditorState, metadataEnd: number) {
    const tree = syntaxTree(state)
    if (tree === this.tree && state.doc === this.doc && metadataEnd === this.metadataEnd) return
    this.metadataEnd = metadataEnd
    // The view advances incomplete parses in short background slices. Retain the
    // last definition snapshot until that pass includes the document's end.
    if (!syntaxTreeAvailable(state)) return
    this.tree = tree; this.doc = state.doc
    const definitions: string[] = []
    tree.iterate({ enter: node => {
      if (node.to <= metadataEnd || ['FencedCode', 'CodeBlock', 'HTMLBlock'].includes(node.name)) return false
      if (node.name !== 'LinkReference') return
      // Container prefixes on continued definition lines are syntax, not URL or
      // title text. Read the relevant nodes instead of copying those prefixes.
      const label = node.node.getChild('LinkLabel'), url = node.node.getChild('URL'), title = node.node.getChild('LinkTitle')
      if (label && url) definitions.push(state.doc.sliceString(label.from, label.to) + ': ' + state.doc.sliceString(url.from, url.to) + (title ? ' ' + state.doc.sliceString(title.from, title.to).replace(/\n\s*>\s?/g, '\n') : ''))
      return false
    } })
    const text = definitions.join('\n')
    if (text === this.definitionText) return
    this.definitionText = text; this.definitions.clear(); this.cache.clear(); this.references.clear(); this.contexts.clear(); this.fragments.clear(); this.fragmentSize = 0
    for (const raw of definitions) {
      const definition = markdownTree(raw).children?.find(node => node.type === 'definition')
      const id = definition?.identifier?.toLowerCase()
      if (id && !this.definitions.has(id)) this.definitions.set(id, raw)
    }
  }
  private fragment(state: EditorState, from: number, to: number) {
    if (from < this.metadataEnd || from >= to || to > state.doc.length) return
    const raw = state.doc.sliceString(from, to)
    if (raw.startsWith('![[')) return raw
    let node = syntaxTree(state).resolveInner(from + 1, 1)
    while (node.parent && !(node.name === 'Image' && node.from === from && node.to === to)) node = node.parent
    if (node.name !== 'Image' || node.from !== from || node.to !== to) return
    const label = node.getChild('LinkLabel')
    let definition = ''
    if (!raw.startsWith('![[') && !node.getChild('URL')) {
      const authored = label ? state.doc.sliceString(label.from + 1, label.to - 1) || state.doc.sliceString(from + 2, label.from - 1) : raw.slice(2, -1)
      const id = markdownTree('[' + authored + ']: rove-reference').children?.find(node => node.type === 'definition')?.identifier?.toLowerCase()
      if (id) definition = this.definitions.get(id) ?? ''
    }
    return raw + (definition ? '\n\n' + definition : '')
  }
  /** Multiline images need their actual list/quote context. Let the maintained
   * Markdown parser interpret container prefixes instead of stripping text with
   * a second grammar. Each enclosing block is parsed at most once per snapshot. */
  private context(state: EditorState, from: number, to: number) {
    if (from < this.metadataEnd || from >= to || to > state.doc.length || state.doc.lineAt(from).number === state.doc.lineAt(to).number) return
    let node = syntaxTree(state).resolveInner(from + 1, 1)
    while (node.parent && !(node.name === 'Image' && node.from === from && node.to === to)) node = node.parent
    if (node.name !== 'Image' || node.from !== from || node.to !== to) return
    while (node.parent && node.parent.name !== 'Document') node = node.parent
    return this.range(state, node.from, node.to)
  }
  /** Reuse the same bounded fragment/definition cache for a visual table. */
  table(state: EditorState, from: number, to: number): MarkdownMediaResource[] {
    this.update(state, markdownFrontmatterEnd(state.doc))
    const context = this.range(state, from, to)
    return [...context.images.values()].map(resource => ({ ...resource, from: resource.from - context.offset, to: resource.to - context.offset }))
      .filter(resource => resource.from >= from && resource.to <= to)
  }
  tableLinks(state: EditorState, from: number, to: number): MarkdownTableLink[] {
    this.update(state, markdownFrontmatterEnd(state.doc))
    const context = this.range(state, from, to), offset = context.offset
    return [...context.links.values()].map(link => ({ ...link, from: link.from - offset, to: link.to - offset, labelFrom: link.labelFrom - offset, labelTo: link.labelTo - offset }))
      .filter(link => link.from >= from && link.to <= to)
  }
  private range(state: EditorState, from: number, to: number) {
    if (this.contextDoc !== state.doc) { this.contextDoc = state.doc; this.contexts.clear() }
    const key = from + ':' + to
    let context = this.contexts.get(key)
    if (!context) {
      // Global definitions precede local duplicates, preserving the first
      // definition's ownership even when it lives outside this container.
      const prefix = this.definitionText ? this.definitionText + '\n\n' : ''
      const raw = state.doc.sliceString(from, to)
      let parsed = this.fragments.get(raw)
      if (parsed) { this.fragments.delete(raw); this.fragments.set(raw, parsed) }
      else {
        const input = prefix + raw, root = markdownGfmTree(input), references = markdownReferences(input, root)
        const labels = new Map<number, { labelFrom: number; labelTo: number }>()
        const visit = (node: MarkdownNode) => {
          if (node.type === 'link' || node.type === 'linkReference') {
            const from = node.position!.start.offset!, start = node.children?.[0]?.position?.start.offset ?? from + 1
            labels.set(from, { labelFrom: start, labelTo: node.children?.at(-1)?.position?.end.offset ?? start })
          }
          node.children?.forEach(visit)
        }
        visit(root)
        parsed = {
          images: new Map(markdownMediaResources(this.path, input, root).filter(item => item.image).map(item => [item.from, item])),
          references: new Map(references.filter(item => item.embed).map(item => [item.from, item])),
          links: new Map(references.filter(item => !item.embed).map(item => {
            const separator = item.wiki ? item.sourceText.indexOf('|') : -1
            const label = item.wiki ? { labelFrom: item.from + (separator < 0 ? 2 : separator + 1), labelTo: item.to - 2 }
              : labels.get(item.from) ?? { labelFrom: item.from, labelTo: item.to }
            return [item.from, { ...item, ...label }]
          })),
        }
        // Reuse unchanged containers across edits without retaining unbounded
        // source snapshots. Changed definitions invalidate every cached fragment.
        if (raw.length <= 1048576) {
          while (this.fragments.size >= 512 || this.fragmentSize + raw.length > 1048576) {
            const oldest = this.fragments.keys().next().value!
            this.fragments.delete(oldest); this.fragmentSize -= oldest.length
          }
          this.fragments.set(raw, parsed); this.fragmentSize += raw.length
        }
      }
      context = { ...parsed, offset: prefix.length - from }
      if (this.contexts.size >= 64) this.contexts.clear()
      this.contexts.set(key, context)
    }
    return context
  }
  reference(state: EditorState, from: number, to: number): MarkdownReference | undefined {
    const context = this.context(state, from, to)
    if (context) {
      const reference = context.references.get(from + context.offset)
      return reference?.to === to + context.offset ? { ...reference, from, to, sourceText: state.doc.sliceString(from, to) } : undefined
    }
    const input = this.fragment(state, from, to)
    if (!input) return
    if (!this.references.has(input)) {
      if (this.references.size >= 512) this.references.clear()
      this.references.set(input, markdownReferences(input).find(reference => reference.embed && reference.from === 0 && reference.to === to - from))
    }
    const reference = this.references.get(input)
    return reference ? { ...reference, from, to } : undefined
  }
  image(state: EditorState, from: number, to: number): MarkdownMediaResource | undefined {
    const context = this.context(state, from, to)
    if (context) {
      const image = context.images.get(from + context.offset)
      return image?.to === to + context.offset ? { ...image, from, to, text: state.doc.sliceString(from, to) } : undefined
    }
    const input = this.fragment(state, from, to)
    if (!input) return
    const raw = state.doc.sliceString(from, to), key = input
    let parsed: MarkdownMediaResource | undefined
    if (this.cache.has(key)) parsed = this.cache.get(key)
    else {
      parsed = markdownMediaResources(this.path, input).find(resource => resource.image && resource.from === 0 && resource.to === raw.length)
      if (this.cache.size >= 512) this.cache.clear()
      this.cache.set(key, parsed)
    }
    return parsed ? { ...parsed, from, to, text: raw } : undefined
  }
}
