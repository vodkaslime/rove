import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state'
import { syntaxTree } from '@codemirror/language'
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { markdownFrontmatterEnd } from './markdown-media-index.js'

export interface MarkdownBlockMarker { from: number; to: number; markerFrom: number; markerTo: number; standalone: boolean }
const cache = new WeakMap<EditorState['doc'], { tree: ReturnType<typeof syntaxTree>; entries: MarkdownBlockMarker[] }>()

/** Use the maintained incremental grammar, including GFM Task paragraphs.
 * This is presentation only; navigation and saving retain their original owners. */
export function markdownBlockMarkers(state: EditorState): MarkdownBlockMarker[] {
  const tree = syntaxTree(state), previous = cache.get(state.doc)
  if (previous?.tree === tree) return previous.entries
  const entries: MarkdownBlockMarker[] = [], metadata = markdownFrontmatterEnd(state.doc)
  tree.iterate({ enter(node) {
    if (node.to <= metadata || ['FencedCode', 'CodeBlock', 'InlineCode', 'HTMLBlock', 'Table', 'LinkReference'].includes(node.name)) return false
    if (!['Paragraph', 'Task'].includes(node.name) && !/^(ATX|Setext)Heading/.test(node.name)) return
    const line = state.doc.lineAt(node.to), start = Math.max(node.from, line.from)
    const suffix = state.doc.sliceString(start, node.to), marker = /(?:^|\s)(\^[\w-]+)[\t ]*$/.exec(suffix)
    if (marker) {
      const from = start + marker.index + marker[0].indexOf('^'), to = from + marker[1]!.length
      // A top-level line containing only a marker carries identity, not prose.
      // Container prefixes stay visible so lists/quotes retain their structure.
      entries.push({ from: node.from, to: node.to, markerFrom: from, markerTo: to,
        standalone: node.name === 'Paragraph' && line.text.trim() === marker[1] && node.node.parent?.name === 'Document' })
    }
    return false
  } })
  cache.set(state.doc, { tree, entries }); return entries
}

/** Height-changing replacements precede viewport calculation. They never remove
 * source characters, enter undo history, or become atomic cursor ranges. */
export function markdownMarkerPresentation(): Extension {
  const refresh = StateEffect.define<null>()
  const decorate = (state: EditorState, entries: MarkdownBlockMarker[]) => Decoration.set(entries.flatMap(entry => {
    // A marker can end a multiline paragraph. Collapse only its own line,
    // never the earlier prose that shares the same grammar node.
    const first = state.doc.lineAt(entry.standalone ? entry.markerFrom : entry.from), last = state.doc.lineAt(entry.to)
    const next = last.to < state.doc.length ? state.doc.lineAt(last.to + 1) : undefined
    // An isolated marker already has a separator before it. A marker attached
    // to multiline prose needs its following separator to keep paragraphs apart.
    const isolated = entry.standalone && entry.from >= first.from
    const end = isolated && next && !next.text.trim() ? next : last
    if (!state.readOnly && state.selection.ranges.some(range => range.from <= end.to && range.to >= first.from)) return []
    if (entry.standalone) return [Decoration.replace({ block: true, inclusiveEnd: false }).range(first.from, Math.min(state.doc.length, end.to + 1))]
    return [Decoration.mark({ class: 'rove-md-syntax', attributes: { 'aria-hidden': 'true', 'data-markdown-block-marker': '' } }).range(entry.markerFrom, entry.markerTo)]
  }), true)
  const field = StateField.define<{ entries: MarkdownBlockMarker[]; decorations: DecorationSet }>({
    create(state) { const entries = markdownBlockMarkers(state); return { entries, decorations: decorate(state, entries) } },
    update(value, transaction) {
      const entries = transaction.docChanged || transaction.effects.some(effect => effect.is(refresh)) || syntaxTree(transaction.state) !== syntaxTree(transaction.startState)
        ? markdownBlockMarkers(transaction.state) : value.entries
      return { entries, decorations: decorate(transaction.state, entries) }
    },
    provide: field => EditorView.decorations.from(field, value => value.decorations),
  })
  const lifecycle = ViewPlugin.fromClass(class {
    private timer?: ReturnType<typeof setTimeout>
    constructor(private readonly view: EditorView) {}
    update(update: ViewUpdate) {
      if (syntaxTree(update.state) === syntaxTree(update.startState)) return
      clearTimeout(this.timer)
      this.timer = setTimeout(() => { this.timer = undefined; this.view.dispatch({ effects: refresh.of(null) }) }, 0)
    }
    destroy() { clearTimeout(this.timer) }
  })
  return [field, lifecycle]
}
