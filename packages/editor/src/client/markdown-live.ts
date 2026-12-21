import { mapMarkdownOptions } from './markdown-configuration.js'
import { markdownLineContainer, MarkdownContainerPrefix, markdownContainerStyle, markdownContainerTheme } from './markdown-containers.js'
import { markdownWebEntries } from './markdown-web-presentation.js'
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { forceParsing, syntaxTree, syntaxTreeAvailable } from '@codemirror/language'
import { Facet, type EditorState, type Range } from '@codemirror/state'
import { MarkdownMediaIndex, markdownFrontmatterEnd } from './markdown-media-index.js'
import { MarkdownMediaOwner, markdownSourceSelected, type MarkdownMediaOptions } from './markdown-media.js'
import { MarkdownReferenceWidget, type MarkdownReferenceRenderer } from './markdown-reference-widget.js'
import { markdownTechnicalPresentation, type MarkdownTechnicalOptions } from './markdown-technical.js'
import { markdownTablePresentation } from './markdown-tables.js'
import { markdownMultilinePresentation } from './markdown-multiline.js'
import { markdownDefinitionPresentation } from './markdown-definitions.js'
import { markdownMarkerPresentation } from './markdown-markers.js'
import { markdownCodePresentation } from './markdown-code.js'
import { markdownPropertyPresentation } from './markdown-properties.js'
import type { MessageKey } from '@rove/runtime/i18n'

export interface MarkdownPresentation extends MarkdownMediaOptions {
  fontFamily: string; fontSize: number; lineHeight: number; width?: number;
  technical?: MarkdownTechnicalOptions;
  editLink?(view: EditorView): void;
  followLink?(position: number, view: EditorView): void;
  attachFiles?(files: File[], view: EditorView, at: number): void;
  reference?: MarkdownReferenceRenderer; followReference?(position: number, view: EditorView): void; editReference?(view: EditorView, position: number): void;
  text(key: MessageKey): string;
}

class Checkbox extends WidgetType {
  constructor(readonly from: number, readonly checked: boolean, readonly label: string, readonly reading: boolean) { super() }
  eq(other: Checkbox) { return this.from === other.from && this.checked === other.checked && this.label === other.label && this.reading === other.reading }
  toDOM(view: EditorView) {
    const input = document.createElement('input'); input.type = 'checkbox'; input.disabled = this.reading; input.checked = this.checked; input.className = 'rove-markdown-check'; input.setAttribute('aria-label', this.label)
    input.onchange = () => { view.dispatch({ changes: { from: this.from + 1, to: this.from + 2, insert: input.checked ? 'x' : ' ' }, userEvent: 'input' }) }
    return input
  }
  ignoreEvent() { return true }
}
class ListMarker extends WidgetType {
  constructor(readonly label: string, readonly ordered: boolean) { super() }
  eq(other: ListMarker) { return this.label === other.label && this.ordered === other.ordered }
  toDOM() {
    const marker = document.createElement('span'); marker.textContent = this.label
    marker.className = this.ordered ? 'rove-markdown-number' : 'rove-markdown-bullet'
    marker.setAttribute('aria-hidden', 'true'); return marker
  }
  ignoreEvent() { return false }
}
/** Presentation decorates the original Markdown buffer; no parser serialization writes a file. */
export function liveMarkdown(options: MarkdownPresentation) { return createLiveMarkdown()(options) }

/** Configuration belongs to each immutable state. Original fields and view
 * plugins survive appearance updates, but still dispose on mode/view changes. */
export function createLiveMarkdown() {
  const configuration = Facet.define<MarkdownPresentation, MarkdownPresentation>({ combine: values => values[0]! })
  const options = (state: EditorState) => state.facet(configuration)
  const properties = markdownPropertyPresentation(options)
  const technical = markdownTechnicalPresentation(mapMarkdownOptions(options, value => value.technical ?? { theme: 'dark', text: key => key }))
  const code = markdownCodePresentation(mapMarkdownOptions(options, value => ({ text: value.text, covered: technical.covers })))
  const definitions = markdownDefinitionPresentation(options)
  const tables = markdownTablePresentation(options)
  const multiline = markdownMultilinePresentation(mapMarkdownOptions(options, value => ({ ...value, covered: (state: EditorState, from: number, to: number) => technical.covers(state, from, to) || tables.covers(state, from, to) })))
  const appearance = (options: MarkdownPresentation) =>
    EditorView.theme({
    '.cm-content': { fontFamily: options.fontFamily, fontSize: options.fontSize + 'px', lineHeight: String(options.lineHeight), padding: '20px var(--rove-markdown-inset, 24px)', width: '100%', maxWidth: (options.width ?? 850) + 'px', boxSizing: 'border-box', marginInline: 'auto' },
    '.cm-content.cm-lineWrapping': { minWidth: '0' },
    // Wrapped source lines share CodeMirror's line-height measurements. Vertical
    // padding is applied once per source line, not once per visual row.
    '.cm-line': { padding: '0' }, '.rove-md-heading-1': { fontSize: 'var(--rove-markdown-heading-one, 1.8em)', fontWeight: '600', lineHeight: '1.35', paddingBlock: '10px' },
    '.rove-md-heading-2': { fontSize: 'var(--rove-markdown-heading-two, 1.45em)', fontWeight: '600', paddingBlock: '7px' }, '.rove-md-heading-3': { fontSize: '1.2em', fontWeight: '600', paddingBlock: '5px' },
    '.rove-md-heading-4, .rove-md-heading-5, .rove-md-heading-6': { fontWeight: '600' },
    '.rove-md-strong': { fontWeight: '650' }, '.rove-md-em': { fontStyle: 'italic' }, '.rove-md-strike': { textDecoration: 'line-through' },
    '.rove-md-syntax': { fontSize: '0', letterSpacing: '0' },
    '.rove-md-bom': { display: 'none' },
    '.rove-md-code, .rove-md-code-line, .rove-md-table': { fontFamily: 'ui-monospace, monospace', background: 'color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent)' },
    // Keep opaque metadata in the content font used by CodeMirror's wrapped-line
    // measurements. Markdown heading/emphasis styles do not apply inside YAML.
    '.rove-md-frontmatter': { background: 'color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent)' },
    '.rove-md-frontmatter, .rove-md-frontmatter span': { fontFamily: 'inherit', fontWeight: '400', fontStyle: 'normal', textDecoration: 'none' },
    '.rove-md-code': { borderRadius: '3px', paddingInline: '3px' },
    '.rove-md-code-line': { paddingInline: '10px' },
    '.rove-md-blank': { lineHeight: '1.15em', minHeight: '1.15em' },
    '.rove-markdown-bullet': { display: 'inline-block', width: '0.6em', textAlign: 'center', color: 'var(--dsw-alias-label-secondary)' },
    '.rove-markdown-number': { fontVariantNumeric: 'tabular-nums', color: 'var(--dsw-alias-label-secondary)' },
    '.rove-md-quote': { borderLeft: '2px solid var(--dsw-alias-border-l1)', paddingLeft: '14px', color: 'var(--dsw-alias-label-secondary)' },
    '.rove-md-link': { textDecoration: 'underline', cursor: 'pointer', color: 'var(--dsw-alias-brand-primary)' },
    '.rove-markdown-media': { display: 'inline-flex', flexDirection: 'column', gap: '6px', minWidth: '0', maxWidth: '100%', verticalAlign: 'top', paddingBlock: '8px' },
    '.rove-markdown-media video': { maxWidth: '100%', width: '560px', maxHeight: '440px', objectFit: 'contain' },
    '.rove-markdown-media audio': { width: '360px', maxWidth: '100%' },
    '.rove-markdown-media-actions': { display: 'flex', flexWrap: 'wrap', gap: '4px 12px', opacity: '0' },
    '.rove-markdown-media:hover .rove-markdown-media-actions, .rove-markdown-media:focus-within .rove-markdown-media-actions': { opacity: '1' },
    '.rove-markdown-media[data-remote-image] .rove-markdown-media-actions': { opacity: '1' },
    '.rove-markdown-image img': { maxWidth: '100%', maxHeight: '440px', objectFit: 'contain', alignSelf: 'flex-start' },
    // An explicit image width sizes the picture, not a one-character-wide
    // caption. Keep a readable figure while respecting narrow table cells.
    '.rove-markdown-image:has(> .rove-markdown-image-caption)': { minWidth: 'min(240px, 100%)' },
    '.rove-markdown-image-frame': { position: 'relative', display: 'block', maxWidth: '100%', lineHeight: '0', alignSelf: 'flex-start' },
    '.rove-markdown-image-caption': { fontSize: '.85em', color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
    '.rove-markdown-media button': { alignSelf: 'flex-start', maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', border: '0', font: '11px system-ui', padding: '2px 0', cursor: 'pointer' },
    '.rove-markdown-media .rove-markdown-image-resize': { position: 'absolute', right: '0', bottom: '0', width: '16px', height: '16px', padding: '0', borderRight: '2px solid currentColor', borderBottom: '2px solid currentColor', color: 'var(--dsw-alias-label-primary)', cursor: 'nwse-resize', background: 'var(--dsw-alias-bg-base)', opacity: '0', touchAction: 'none' },
    '.rove-markdown-image:hover .rove-markdown-image-resize, .rove-markdown-image:focus-within .rove-markdown-image-resize': { opacity: '1' },
    '.rove-markdown-image-resize:focus-visible': { outline: '1px solid currentColor', outlineOffset: '2px' },
    '.rove-markdown-media-status': { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' },
    '.rove-markdown-check': { verticalAlign: 'middle', marginInline: '2px 7px', accentColor: 'var(--dsw-alias-brand-primary)' },
    '.rove-markdown-reference': { display: 'inline-block', width: '100%', maxWidth: '100%', minWidth: '0', whiteSpace: 'normal', verticalAlign: 'top', paddingBlock: '8px' },
  })
  const presentation = ViewPlugin.fromClass(class {
    decorations: DecorationSet
    private index: MarkdownMediaIndex
    private readonly media: MarkdownMediaOwner
    private parseTimer?: ReturnType<typeof setTimeout>
    private closed = false
    private headings?: { doc: EditorState['doc']; tree: ReturnType<typeof syntaxTree>; ranges: Range<Decoration>[] }
    constructor(view: EditorView) {
      this.index = new MarkdownMediaIndex(options(view.state).path)
      this.media = new MarkdownMediaOwner(options(view.state))
      this.decorations = this.build(view); this.finishParsing(view)
    }
    update(update: ViewUpdate) {
      const before = options(update.startState), next = options(update.state)
      if (before && before.path !== next.path) this.index = new MarkdownMediaIndex(next.path)
      this.media.configure(next, update.view); this.media.update(update)
      if (technical.changed(update)) this.headings = undefined
      if (before !== next || update.docChanged || update.selectionSet || update.viewportChanged || update.focusChanged || technical.changed(update) || syntaxTree(update.state) !== syntaxTree(update.startState)) this.decorations = this.build(update.view); this.finishParsing(update.view) }
    destroy() { this.closed = true; clearTimeout(this.parseTimer); this.media.dispose() }
    private finishParsing(view: EditorView) {
      if (this.closed || this.parseTimer !== undefined || syntaxTreeAvailable(view.state)) return
      // References may be defined well beyond the viewport. Continue the existing
      // incremental parser without putting an unbounded parse in a keystroke.
      this.parseTimer = setTimeout(() => {
        this.parseTimer = undefined
        if (this.closed) return
        forceParsing(view, view.state.doc.length, 15)
        this.finishParsing(view)
      }, 30)
    }
    private headingLines(state: EditorState) {
      const tree = syntaxTree(state)
      if (this.headings?.doc === state.doc && this.headings.tree === tree) return this.headings.ranges
      const frontmatter = markdownFrontmatterEnd(state.doc), headings = new Map<number, string>()
      const bom = /^\ufeff(#{1,6}) /.exec(state.doc.line(1).text)
      if (bom && !frontmatter) headings.set(0, bom[1]!.length.toString())
      tree.iterate({ enter: node => {
        if (node.name === 'Document') return
        if (node.to < frontmatter || ['FencedCode', 'CodeBlock', 'HTMLBlock', 'Table', 'LinkReference'].includes(node.name)) return false
        if (node.from >= frontmatter && /^(ATX|Setext)Heading/.test(node.name)
          && !technical.covers(state, node.from, node.to)) headings.set(state.doc.lineAt(node.from).from, node.name.at(-1)!)
        if (node.name === 'Paragraph' || /^(ATX|Setext)Heading/.test(node.name)) return false
      } })
      // CodeMirror can keep a caret line mounted outside visibleRanges. Its
      // heading height must remain stable when the viewport or pane moves.
      // Reuse parsed structure across scrolling; media remains viewport-owned.
      const ranges = [...headings].map(([from, level]) => Decoration.line({ class: 'rove-md-heading-' + level }).range(from))
      this.headings = { doc: state.doc, tree, ranges }; return ranges
    }
    build(view: EditorView) {
      const state = view.state, options = state.facet(configuration), ranges = [...this.headingLines(state)], lines = new Set<string>(), embedded = new Set<number>(), tree = syntaxTree(state), ordered = new Map<number, string>()
      const frontmatter = markdownFrontmatterEnd(state.doc), source = state.doc.toString(), containers = new Map<number, number>(), web = markdownWebEntries(state)
      this.index.update(state, frontmatter)
      this.media.reconcile(resource => resource.to > tree.length && !syntaxTreeAvailable(state) ? resource : this.index.image(state, resource.from, resource.to))
      const selected = (from: number, to: number) => markdownSourceSelected(view, from, to)
      const line = (at: number, name: string) => { const from = state.doc.lineAt(at).from, key = from + ':' + name; if (!lines.has(key)) { lines.add(key); ranges.push(Decoration.line({ class: name }).range(from)) } }
      for (const visible of view.visibleRanges) for (let at = state.doc.lineAt(visible.from).from; at <= visible.to;) {
        const row = state.doc.lineAt(at), context = markdownLineContainer(state, at, source)
        if (context && row.from >= frontmatter && !selected(row.from, row.to)) {
          const leaf = tree.resolveInner(context.to, 1)
          let block = containers.has(row.from) || web.some(card => row.from <= card.to && row.to >= card.from)
          for (let parent: typeof leaf | null = leaf; parent; parent = parent.parent)
            if (['Table', 'FencedCode', 'CodeBlock'].includes(parent.name)) { block = true; break }
          if (!block && !technical.covers(state, context.to, context.to)) {
            containers.set(row.from, context.to)
            ranges.push(Decoration.line({ class: 'rove-markdown-container-line', attributes: { style: markdownContainerStyle(context) } }).range(row.from))
            ranges.push(Decoration.replace({ widget: new MarkdownContainerPrefix(context) }).range(context.from, context.to))
          }
        }
        if (row.to === state.doc.length) break
        at = row.to + 1
      }
      if (state.doc.sliceString(0, 1) === '\ufeff' && view.visibleRanges.some(range => range.from === 0)) {
        const heading = /^\ufeff(#{1,6}) /.exec(state.doc.line(1).text)
        if (heading && !frontmatter && !selected(0, state.doc.line(1).to)) ranges.push(Decoration.mark({ class: 'rove-md-syntax' }).range(1, heading[0].length))
      }
      for (const visible of view.visibleRanges) tree.iterate({ from: visible.from, to: visible.to, enter: node => {
        const { from, to, name } = node
        if (name === 'Document') return
        const containerEnd = containers.get(state.doc.lineAt(from).from)
        if (containerEnd !== undefined && to <= containerEnd) return false
        if (definitions.covers(state, from, to) || technical.covers(state, from, to) || tables.covers(state, from, to) || multiline.covers(state, from, to)) return false
        if (from < frontmatter) { for (let at = state.doc.lineAt(from).from; at < Math.min(to, frontmatter);) { line(at, 'rove-md-frontmatter'); at = state.doc.lineAt(at).to + 1 }; return false }
        if (['FencedCode', 'CodeBlock', 'Table'].includes(name)) {
          for (let at = Math.max(state.doc.lineAt(from).from, state.doc.lineAt(visible.from).from); at <= Math.min(to, visible.to);) { line(at, name === 'Table' ? 'rove-md-table' : 'rove-md-code-line'); const end = state.doc.lineAt(at).to; if (end >= to || end === state.doc.length) break; at = end + 1 }
          if (name === 'FencedCode') for (const mark of node.node.getChildren('QuoteMark')) if (!selected(mark.from, mark.to)) ranges.push(Decoration.mark({ class: 'rove-md-syntax', attributes: { 'aria-hidden': 'true' } }).range(mark.from, mark.to))
          return false
        }
        if (name === 'ListMark' && !selected(from, to)) {
          const item = node.node.parent, list = item?.parent
          if (list?.name === 'BulletList') ranges.push(Decoration.replace(item?.getChild('Task') ? {} : { widget: new ListMarker('•', false) }).range(from, to))
          else if (list?.name === 'OrderedList') {
            if (!ordered.has(from)) {
              const items = list.getChildren('ListItem'), first = items[0]?.getChild('ListMark')
              const start = first ? Number.parseInt(state.doc.sliceString(first.from, first.to), 10) : 1
              items.forEach((entry, index) => { const mark = entry.getChild('ListMark'); if (mark) ordered.set(mark.from, String(start + index) + '.') })
            }
            ranges.push(Decoration.replace({ widget: new ListMarker(ordered.get(from)!, true) }).range(from, to))
          }
          return false
        }
        const style = ({ StrongEmphasis: 'rove-md-strong', Emphasis: 'rove-md-em', Strikethrough: 'rove-md-strike', InlineCode: 'rove-md-code' } as Record<string, string>)[name]
        if (style && to > from) ranges.push(Decoration.mark({ class: style }).range(from, to))
        if (name === 'Image' && !selected(from, to) && state.doc.lineAt(from).number === state.doc.lineAt(to).number) {
          const reference = options.reference && this.index.reference(state, from, to)
          if (reference) { ranges.push(Decoration.replace({ widget: new MarkdownReferenceWidget(options.path, reference, options.reference!, options.followReference!, options.editReference, !state.readOnly) }).range(from, to)); embedded.add(from); return false }
          const resource = this.index.image(state, from, to)
          if (resource) { ranges.push(Decoration.replace({ widget: this.media.widget(resource) }).range(from, to)); return false }
        }
        // An empty checkbox preceding a nested block needs a portable space
        // entity for GFM. Present that structural placeholder as empty, while
        // keeping its exact source visible when the user edits this line.
        if (name === 'Entity' && state.doc.sliceString(from, to) === '&#32;' && node.node.parent?.name === 'Task'
          && node.node.parent.to === to && /^\[[ xX]\][\t ]+$/.test(state.doc.sliceString(node.node.parent.from, from)) && !selected(from, to)) {
          ranges.push(Decoration.mark({ class: 'rove-md-syntax', attributes: { 'aria-hidden': 'true', 'data-markdown-empty-checkbox': '' } }).range(from, to)); return false
        }
        if (name === 'TaskMarker' && !selected(from, to)) { ranges.push(Decoration.replace({ widget: new Checkbox(from, /x/i.test(state.doc.sliceString(from, to)), options.text('Toggle Markdown checkbox'), state.readOnly) }).range(from, to)); return false }
        if (name === 'Link') {
          const url = node.node.getChild('URL')
          if (!url) ranges.push(Decoration.mark({ class: 'rove-md-link' }).range(from, to))
          if (url) {
            ranges.push(Decoration.mark({ class: 'rove-md-link', attributes: { 'data-markdown-link': state.doc.sliceString(url.from, url.to) } }).range(from, to))
            if (!selected(from, to)) ranges.push(Decoration.mark({ class: 'rove-md-syntax', attributes: { 'aria-hidden': 'true' } }).range(url.from, url.to))
          }
        }
        if (name === 'LinkLabel' && node.node.parent?.name === 'Link' && !selected(from, to)) ranges.push(Decoration.mark({ class: 'rove-md-syntax', attributes: { 'aria-hidden': 'true' } }).range(from, to))
        if (['HeaderMark', 'EmphasisMark', 'CodeMark', 'QuoteMark', 'StrikethroughMark', 'LinkMark', 'LinkTitle'].includes(name) && !selected(from, to) && to > from && node.node.parent?.name !== 'Image')
          ranges.push(Decoration.mark({ class: 'rove-md-syntax', attributes: { 'aria-hidden': 'true' } }).range(from, to))
      } })
      for (const visible of view.visibleRanges) for (let at = state.doc.lineAt(visible.from).from; at <= visible.to;) {
        const source = state.doc.lineAt(at)
        if (source.from >= frontmatter && !source.text.trim() && !selected(source.from, source.to) && !lines.has(source.from + ':rove-md-code-line') && !lines.has(source.from + ':rove-md-table')) {
          let excluded = false
          for (let node = tree.resolve(source.from, 1); node; node = node.parent!) if (['FencedCode', 'CodeBlock', 'HTMLBlock', 'Table', 'LinkReference'].includes(node.name)) { excluded = true; break }
          if (!excluded) line(source.from, 'rove-md-blank')
        }
        if (source.to === state.doc.length) break
        at = source.to + 1
      }
      if (options.reference) for (const visible of view.visibleRanges) for (const match of state.doc.sliceString(visible.from, visible.to).matchAll(/!\[\[([^\]\r\n]+)\]\]/g)) {
        const from = visible.from + match.index!, to = from + match[0].length
        if (embedded.has(from) || from < frontmatter || selected(from, to) || definitions.covers(state, from, to) || technical.covers(state, from, to)) continue
        if ((/\\+$/.exec(state.doc.sliceString(state.doc.lineAt(from).from, from))?.[0].length ?? 0) % 2) continue
        let excluded = false
        for (let node = tree.resolveInner(from + 1, 1); node; node = node.parent!) if (/Code|HTML/.test(node.name)) { excluded = true; break }
        if (excluded) continue
        const reference = this.index.reference(state, from, to)
        if (reference) ranges.push(Decoration.replace({ widget: new MarkdownReferenceWidget(options.path, reference, options.reference, options.followReference!, options.editReference, !state.readOnly) }).range(from, to))
      }
      for (const visible of view.visibleRanges) for (const match of state.doc.sliceString(visible.from, visible.to).matchAll(/\[\[([^\]\r\n]+)\]\]/g)) {
        const from = visible.from + match.index!, to = from + match[0].length
        if (from < frontmatter || state.doc.sliceString(Math.max(0, from - 1), from) === '!' || technical.covers(state, from, to)) continue
        const prefix = state.doc.sliceString(state.doc.lineAt(from).from, from)
        if ((/\\+$/.exec(prefix)?.[0].length ?? 0) % 2) continue
        let excluded = false
        for (let node = tree.resolveInner(from, 1); node; node = node.parent!) if (/Code|HTML|Image|Link/.test(node.name)) { excluded = true; break }
        if (excluded) continue
        ranges.push(Decoration.mark({ class: 'rove-md-link', attributes: { 'data-markdown-wiki': match[1]!.split('|')[0]! } }).range(from, to))
        if (!selected(from, to)) {
          const alias = match[0].indexOf('|'), start = alias >= 0 ? from + alias + 1 : from + 2
          ranges.push(Decoration.mark({ class: 'rove-md-syntax', attributes: { 'aria-hidden': 'true' } }).range(from, start))
          ranges.push(Decoration.mark({ class: 'rove-md-syntax', attributes: { 'aria-hidden': 'true' } }).range(to - 2, to))
        }
      }
      return Decoration.set(ranges, true)
    }
  }, { decorations: plugin => plugin.decorations })
  const extensions = [markdownContainerTheme, properties, definitions.extensions, markdownMarkerPresentation(), technical.extensions, code, tables.extensions, multiline.extensions,
    EditorView.editorAttributes.of({ class: 'rove-markdown-live' }), presentation]
  return (options: MarkdownPresentation) => [configuration.of(options), extensions, appearance(options)]
}
