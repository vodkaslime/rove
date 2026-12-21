import { markdownOptions, type MarkdownOptions } from './markdown-configuration.js'
import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state'
import { syntaxTree } from '@codemirror/language'
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { markdownFrontmatterEnd } from './markdown-media-index.js'
import type { MessageKey } from '@rove/runtime/i18n'

export interface MarkdownDefinitionGroup { from: number; to: number; count: number; raw: string; context: string }
const cache = new WeakMap<EditorState['doc'], { tree: ReturnType<typeof syntaxTree>; entries: MarkdownDefinitionGroup[] }>()

/** Parse syntax only once per incremental tree/buffer. Caret and viewport changes
 * reuse these ranges; no display operation serializes or writes Markdown. */
export function markdownDefinitionGroups(state: EditorState): MarkdownDefinitionGroup[] {
  const tree = syntaxTree(state), cached = cache.get(state.doc)
  if (cached?.tree === tree) return cached.entries
  const entries: MarkdownDefinitionGroup[] = [], metadata = markdownFrontmatterEnd(state.doc)
  tree.iterate({ enter(node) {
    if (node.to <= metadata || ['FencedCode', 'CodeBlock', 'InlineCode', 'HTMLBlock'].includes(node.name)) return false
    if (node.name !== 'LinkReference') return
    if (node.from < metadata || !node.node.getChild('LinkLabel') || !node.node.getChild('URL')) return false
    const containers: string[] = []
    for (let parent = node.node.parent; parent && parent.name !== 'Document'; parent = parent.parent) containers.push(parent.name + ':' + parent.from)
    const context = containers.join('/'), previous = entries.at(-1)
    if (previous && previous.context === context && /^[\t >\n]*$/.test(state.doc.sliceString(previous.to, node.from))) {
      previous.to = node.to; previous.count++; previous.raw = state.doc.sliceString(previous.from, previous.to)
    } else entries.push({ from: node.from, to: node.to, count: 1, raw: state.doc.sliceString(node.from, node.to), context })
    return false
  } })
  cache.set(state.doc, { tree, entries }); return entries
}

type Options = { text(key: MessageKey): string }
interface Presentation { entries: MarkdownDefinitionGroup[]; decorations: DecorationSet }

export function markdownDefinitionPresentation(configuration: MarkdownOptions<Options>): { extensions: Extension; covers(state: EditorState, from: number, to: number): boolean } {
  const refresh = StateEffect.define<null>()
  class Definitions extends WidgetType {
    constructor(readonly entry: MarkdownDefinitionGroup, readonly options: Options) { super() }
    eq(other: Definitions) { return this.entry.raw === other.entry.raw && this.entry.count === other.entry.count && this.options === other.options }
    toDOM(view: EditorView) {
      const options = this.options
      const element = document.createElement('span'), button = document.createElement('button')
      element.className = 'rove-markdown-definitions'; element.contentEditable = 'false'; element.dataset.markdownDefinitions = String(this.entry.count)
      button.type = 'button'; button.textContent = options.text('Link definitions') + ' · ' + this.entry.count
      button.setAttribute('aria-label', options.text('Edit link definitions'))
      button.onclick = () => {
        if (!element.isConnected || view.state.readOnly) return
        const from = view.posAtDOM(element), current = view.state.field(field).entries.find(entry => entry.from === from)
        if (!current) return
        view.dispatch({ selection: { anchor: current.from }, scrollIntoView: true }); view.focus()
      }
      element.append(button); return element
    }
    updateDOM(element: HTMLElement) {
      const button = element.querySelector('button')!
      element.dataset.markdownDefinitions = String(this.entry.count)
      button.textContent = this.options.text('Link definitions') + ' · ' + this.entry.count
      button.setAttribute('aria-label', this.options.text('Edit link definitions')); return true
    }
    ignoreEvent() { return true }
  }
  const decorate = (state: EditorState, entries: MarkdownDefinitionGroup[]) => Decoration.set(entries.flatMap(entry => {
    if (!state.readOnly && state.selection.ranges.some(range => range.from <= state.doc.lineAt(entry.to).to && range.to >= state.doc.lineAt(entry.from).from)) return []
    // An unprefixed reading-only definition can consume its whole line. Keep
    // the following line's decorations outside this replacement boundary.
    const first = state.doc.lineAt(entry.from), last = state.doc.lineAt(entry.to)
    if (state.readOnly && /^[\t ]*$/.test(state.doc.sliceString(first.from, entry.from))) return [
      Decoration.replace({ block: true, inclusiveEnd: false }).range(first.from, Math.min(state.doc.length, last.to + 1)),
    ]
    return [Decoration.replace({ ...(state.readOnly ? {} : { widget: new Definitions(entry, markdownOptions(configuration, state)) }), inclusive: false }).range(entry.from, entry.to)]
  }), true)
  const field = StateField.define<Presentation>({
    create(state) { const entries = markdownDefinitionGroups(state); return { entries, decorations: decorate(state, entries) } },
    update(value, transaction) {
      const entries = transaction.docChanged || transaction.effects.some(effect => effect.is(refresh)) || syntaxTree(transaction.state) !== syntaxTree(transaction.startState)
        ? markdownDefinitionGroups(transaction.state) : value.entries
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
  return { extensions: [field, lifecycle, EditorView.theme({
    '.rove-markdown-definitions': { display: 'inline-block', maxWidth: '100%', verticalAlign: 'baseline' },
    '.rove-markdown-definitions button': { border: '0', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', font: '12px system-ui', padding: '4px 0', cursor: 'pointer', maxWidth: '100%', whiteSpace: 'normal' },
    '.rove-markdown-definitions button:hover, .rove-markdown-definitions button:focus-visible': { color: 'var(--dsw-alias-label-primary)', textDecoration: 'underline', outline: 'none' },
  })], covers: (state, from, to) => state.field(field, false)?.entries.some(entry => from >= entry.from && to <= entry.to) ?? false }
}
