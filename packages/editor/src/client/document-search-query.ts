import { Fragment, Slice, type Mark, type Node } from 'prosemirror-model'
import type { EditorState } from 'prosemirror-state'
import { SearchQuery, type SearchResult } from 'prosemirror-search'
import { documentSearchTextRuns, searchTextOffset, selectedDocumentSearchText } from './document-search-text.js'

function preserveMarks(fragment: Fragment, marks: readonly Mark[]): Fragment {
  const nodes: Node[] = []
  fragment.forEach(node => {
    nodes.push(node.isText ? node.mark(marks.reduce((current, mark) => mark.addToSet(current), node.marks))
      : node.content.size ? node.copy(preserveMarks(node.content, marks)) : node)
  })
  return Fragment.fromArray(nodes)
}

function copyIdentities(fragment: Fragment, copied?: (source: string, id: string) => void): Fragment {
  const nodes: Node[] = []
  fragment.forEach(node => {
    if (node.isText) { nodes.push(node); return }
    const content = copyIdentities(node.content, copied)
    if (typeof node.attrs.id === 'string' && node.attrs.id) {
      const id = crypto.randomUUID()
      copied?.(node.attrs.id, id)
      nodes.push(node.type.create({ ...node.attrs, id }, content, node.marks))
    } else nodes.push(node.copy(content))
  })
  return Fragment.fromArray(nodes)
}

/** Keep non-inclusive marks when replacing their entire text (e.g. a link).
 * marksAcross intentionally drops them at a boundary for ordinary typing. Search
 * replacements should retain a mark shared by all matched text, never a link
 * belonging to just one part of the range. Capture-group slices stay intact.
 */
export class DocumentSearchQuery extends SearchQuery {
  private readonly textQuery: SearchQuery
  constructor(config: ConstructorParameters<typeof SearchQuery>[0], private readonly copied?: (source: string, id: string) => void) {
    super(config)
    const text = config.literal ? config.search : config.search.replace(/\\([nrt\\])/g, (_, character: string) => character === 'n' ? '\n' : character === 'r' ? '\r' : character === 't' ? '\t' : '\\')
    // Use the maintained regex matcher for literal text as well. Unicode case
    // conversion can change string length; repeatedly lowercasing a joined run
    // also makes highlighting many literal matches quadratic in its length.
    this.textQuery = new SearchQuery({ ...config, search: config.regexp ? config.search : text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), regexp: true, filter: undefined })
  }
  private find(state: EditorState, from: number, to: number, backwards: boolean): SearchResult | null {
    if (!this.valid || (backwards ? from <= to : from >= to)) return null
    const runs = documentSearchTextRuns(state.doc)
    for (let index = backwards ? runs.length - 1 : 0; backwards ? index >= 0 : index < runs.length; index += backwards ? -1 : 1) {
      const { state: projected, positions } = runs[index]!
      const lower = Math.max(0, searchTextOffset(positions, backwards ? to : from, 1))
      const upper = Math.min(positions.length - 1, searchTextOffset(positions, backwards ? from : to, -1))
      if (lower > upper) continue
      let cursor = backwards ? upper + 1 + (upper === positions.length - 1 && from > positions[upper]! ? 1 : 0) : lower + 1
      const limit = backwards ? lower + 1 : upper + 1
      // Include a text run's closing boundary for zero-width end matches.
      const end = !backwards && upper === positions.length - 1 ? limit + 1 : limit
      for (;;) {
        const result = backwards ? this.textQuery.findPrev(projected, cursor, limit) : this.textQuery.findNext(projected, cursor, end)
        if (!result) break
        const map = (position: number) => positions[position - 1]!
        let match = this.regexp ? result.match : null
        if (match) {
          match = Object.assign([...match], match)
          // Upstream replacement uses capture indices to retain original rich
          // slices. Map those indices, including lookaround captures, back to
          // the original document instead of rebuilding text or block content.
          match.indices = result.match!.indices?.map(span => span && [map(result.matchStart + span[0]), map(result.matchStart + span[1])]) as RegExpIndicesArray
        }
        const mapped = { from: map(result.from), to: map(result.to), match, matchStart: match ? 0 : map(result.from) }
        if (mapped.from >= Math.min(from, to) && mapped.to <= Math.max(from, to) && (!this.filter || this.filter(state, mapped))) return mapped
        // A Unicode regex can round an offset inside a surrogate pair back to
        // its leading code unit. Rejected matches must still advance the cursor.
        cursor = backwards ? Math.min(cursor - 1, result.to - 1) : Math.max(cursor + 1, result.to, result.from + 1)
      }
    }
    return null
  }
  override findNext(state: EditorState, from = 0, to = state.doc.content.size) { return this.find(state, from, to, false) }
  override findPrev(state: EditorState, from = state.doc.content.size, to = 0) { return this.find(state, from, to, true) }
  override getReplacements(state: EditorState, result: SearchResult) {
    let common: Mark[] | undefined
    state.doc.nodesBetween(result.from, result.to, node => {
      if (!node.isText) return
      common = common ? common.filter(mark => mark.isInSet(node.marks)) : node.marks.filter(mark => mark.type.spec.inclusive === false)
    })
    const marks = common ?? []
    return super.getReplacements(state, result).filter(change => {
      let text = '', inlineText = true
      change.insert.content.forEach(node => { if (!node.isText) inlineText = false; else text += node.text })
      // A captured paragraph separator replaced by the same newline retains
      // its actual blocks, IDs and metadata instead of becoming a soft break.
      return !inlineText || text !== selectedDocumentSearchText(state.doc, change.from, change.to)
    }).map(change => {
      let content = marks.length ? preserveMarks(change.insert.content, marks) : change.insert.content
      const parent = state.doc.resolve(change.from).parent, lineBreak = state.schema.nodes.hardBreak ?? state.schema.nodes.hard_break
      // Multiline replacement inserts the editor's ordinary soft line breaks,
      // as Shift+Enter does. Code blocks retain literal newlines.
      if (lineBreak && !parent.type.spec.code && parent.contentMatchAt(0).matchType(lineBreak)) {
        const nodes: Node[] = []
        content.forEach(node => {
          if (!node.isText || !node.text!.includes('\n')) { nodes.push(node); return }
          node.text!.split('\n').forEach((line, index) => { if (index) nodes.push(lineBreak.create()); if (line) nodes.push(state.schema.text(line, node.marks)) })
        })
        content = Fragment.fromArray(nodes)
      }
      // Copied multiline captures can include structural nodes. Allocate their
      // new identities before the existing transaction and preserve opaque
      // properties in the original editing archive, as ordinary block copying does.
      return { ...change, insert: new Slice(copyIdentities(content, this.copied), change.insert.openStart, change.insert.openEnd) }
    })
  }
}

/** Decorations omit empty ranges; count zero-width regex results as well. */
export function documentSearchMatches(query: SearchQuery, state: EditorState): SearchResult[] {
  const matches: SearchResult[] = []
  if (!query.valid) return matches
  for (let pos = 0; pos <= state.doc.content.size;) {
    const match = query.findNext(state, pos)
    if (!match) break
    const previous = matches.at(-1)
    if (!previous || match.from !== previous.from || match.to !== previous.to) matches.push(match)
    pos = Math.max(match.to, pos + 1)
  }
  return matches
}
