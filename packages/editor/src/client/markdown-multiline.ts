import { markdownOptions, type MarkdownOptions } from './markdown-configuration.js'
import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { syntaxTree, syntaxTreeAvailable } from '@codemirror/language'
import { MarkdownMediaIndex, markdownMediaIndexes, markdownFrontmatterEnd } from './markdown-media-index.js'
import { MarkdownMediaOwner, type MarkdownMediaOptions } from './markdown-media.js'
import { MarkdownReferenceWidget, type MarkdownReferenceRenderer } from './markdown-reference-widget.js'
import type { MarkdownReference } from '../shared/markdown-links.js'
import type { MarkdownMediaResource } from '../shared/markdown-resources.js'

export type MultilineEmbed = { from: number; to: number } & ({ resource: MarkdownMediaResource; reference?: never } | { reference: MarkdownReference; resource?: never })

/** The incremental tree excludes fenced/code/HTML syntax. The shared parser
 * resolves actual content; original offsets always address the unchanged buffer. */
export function multilineEmbeds(state: EditorState, index: MarkdownMediaIndex): MultilineEmbed[] {
  const entries: MultilineEmbed[] = [], tree = syntaxTree(state)
  const metadataEnd = markdownFrontmatterEnd(state.doc)
  index.update(state, metadataEnd)
  tree.iterate({ enter: node => {
    if (node.to <= metadataEnd || ['FencedCode', 'CodeBlock', 'HTMLBlock', 'InlineCode', 'Table'].includes(node.name)) return false
    if (node.name !== 'Image') return
    const { from, to } = node
    if (from < metadataEnd || state.doc.lineAt(from).number === state.doc.lineAt(to).number) return false
    const reference = index.reference(state, from, to)
    if (reference) entries.push({ from, to, reference })
    else { const resource = index.image(state, from, to); if (resource) entries.push({ from, to, resource }) }
    return false
  } })
  return entries
}

export function multilineSelected(state: EditorState, from: number, to: number) {
  return !state.readOnly && state.selection.ranges.some(range => range.from <= state.doc.lineAt(to).to && range.to >= state.doc.lineAt(from).from)
}

interface Options extends MarkdownMediaOptions {
  reference?: MarkdownReferenceRenderer; followReference?(position: number, view: EditorView): void; editReference?(view: EditorView, position: number): void;
  covered(state: EditorState, from: number, to: number): boolean;
}
interface Presentation { entries: MultilineEmbed[]; decorations: DecorationSet }

/** Newline-spanning replacements must be supplied before viewport calculation.
 * Only mounted widgets acquire resources, through the same media owner as the
 * single-line presentation. The original source history and saves are untouched. */
export function markdownMultilinePresentation(configuration: MarkdownOptions<Options>): { extensions: Extension; covers(state: EditorState, from: number, to: number): boolean } {
  const refresh = StateEffect.define<null>(), indexes = markdownMediaIndexes()
  const mounts = new WeakMap<HTMLElement, ReturnType<MarkdownMediaOwner['widget']>>()
  const lifecycle = ViewPlugin.fromClass(class {
    readonly media: MarkdownMediaOwner
    private timer?: ReturnType<typeof setTimeout>
    constructor(private readonly view: EditorView) { this.media = new MarkdownMediaOwner(markdownOptions(configuration, view.state), (view, from, to) => multilineSelected(view.state, from, to)) }
    update(update: ViewUpdate) {
      this.media.configure(markdownOptions(configuration, update.state), update.view)
      this.media.update(update)
      const tree = syntaxTree(update.state)
      if (update.docChanged || tree !== syntaxTree(update.startState) || !update.startState.field(field, false) || markdownOptions(configuration, update.state).path !== markdownOptions(configuration, update.startState).path) {
        const index = indexes(update.state, markdownOptions(configuration, update.state).path)
        index.update(update.state, markdownFrontmatterEnd(update.state.doc))
        this.media.reconcile(resource => resource.to > tree.length && !syntaxTreeAvailable(update.state) ? resource : index.image(update.state, resource.from, resource.to))
        if (tree !== syntaxTree(update.startState)) { clearTimeout(this.timer); this.timer = setTimeout(() => this.view.dispatch({ effects: refresh.of(null) }), 0) }
      }
    }
    destroy() { clearTimeout(this.timer); this.media.dispose() }
  })
  class MediaWidget extends WidgetType {
    constructor(readonly resource: MarkdownMediaResource) { super() }
    eq(other: MediaWidget) {
      const { from: _from, to: _to, ...content } = this.resource, { from: _nextFrom, to: _nextTo, ...next } = other.resource
      return JSON.stringify(content) === JSON.stringify(next)
    }
    toDOM(view: EditorView) {
      const owner = view.plugin(lifecycle)
      if (!owner) throw new Error('The Markdown media view is unavailable.')
      const delegate = owner.media.widget(this.resource), element = delegate.toDOM(view)
      mounts.set(element, delegate)
      return element
    }
    destroy(element: HTMLElement) { mounts.get(element)?.destroy(); mounts.delete(element) }
    ignoreEvent() { return true }
  }
  const decorate = (state: EditorState, entries: MultilineEmbed[]) => {
    const options = markdownOptions(configuration, state)
    return Decoration.set(entries.flatMap(entry => {
    if (options.covered(state, entry.from, entry.to) || multilineSelected(state, entry.from, entry.to)) return []
    const widget = entry.resource ? new MediaWidget(entry.resource) : options.reference && options.followReference ? new MarkdownReferenceWidget(options.path, entry.reference, options.reference, options.followReference, options.editReference, !state.readOnly) : undefined
    return widget ? [Decoration.replace({ widget }).range(entry.from, entry.to)] : []
  }), true)
  }
  const field: StateField<Presentation> = StateField.define<Presentation>({
    create(state) { const entries = multilineEmbeds(state, indexes(state, markdownOptions(configuration, state).path)); return { entries, decorations: decorate(state, entries) } },
    update(value, transaction) {
      const entries = !transaction.startState.field(field, false) || markdownOptions(configuration, transaction.state).path !== markdownOptions(configuration, transaction.startState).path || transaction.docChanged || transaction.effects.some(effect => effect.is(refresh)) ? multilineEmbeds(transaction.state, indexes(transaction.state, markdownOptions(configuration, transaction.state).path)) : value.entries
      // Technical/table presentation may settle asynchronously. Always respect
      // its ownership before installing a replacement over those source bytes.
      return { entries, decorations: decorate(transaction.state, entries) }
    },
    provide: field => EditorView.decorations.from(field, value => value.decorations),
  })
  return { extensions: [field, lifecycle], covers: (state, from, to) => state.field(field, false)?.entries.some(entry => from >= entry.from && to <= entry.to) ?? false }
}
