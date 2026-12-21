import { markdownOptions, type MarkdownOptions } from './markdown-configuration.js'
import { markdownContainer, presentMarkdownContainer, sameMarkdownContainer, type MarkdownContainer } from './markdown-containers.js'
import { StateEffect, StateField, type EditorState, type Text, type Extension } from '@codemirror/state'
import { syntaxTree } from '@codemirror/language'
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import type { MessageKey } from '@rove/runtime/i18n'
import { hasMarkdownTechnical, type MarkdownTechnical } from '../shared/markdown-technical.js'
import { technicalMarkup } from './technical-render.js'

export interface MarkdownTechnicalOptions { theme: 'dark' | 'light'; text(key: MessageKey): string }
const parsed = StateEffect.define<{ doc: Text; entries: MarkdownTechnical[]; error?: boolean }>()
const mounts = new WeakMap<HTMLElement, { update(widget: TechnicalWidget, view: EditorView): boolean; dispose(): void }>()

class TechnicalWidget extends WidgetType {
  constructor(readonly entry: MarkdownTechnical, readonly options: MarkdownTechnicalOptions, readonly container?: MarkdownContainer, readonly reading = false) { super() }
  eq(other: TechnicalWidget) { return this.entry.raw === other.entry.raw && this.entry.source === other.entry.source && this.entry.kind === other.entry.kind && this.entry.inline === other.entry.inline && this.options === other.options && this.reading === other.reading && sameMarkdownContainer(this.container, other.container) }
  toDOM(view: EditorView) {
    let widget: TechnicalWidget = this
    const entry = this.entry, host = document.createElement(entry.inline ? 'span' : 'figure')
    host.className = 'rove-markdown-technical' + (entry.inline ? ' rove-markdown-formula-inline' : '')
    host.contentEditable = 'false'; host.dataset.markdownTechnical = entry.inline ? 'inline-math' : entry.kind
    let live = true, generation = 0, timer: ReturnType<typeof setTimeout> | undefined
    let pending = true, failed = false, failure: unknown
    const button = document.createElement('button'); button.type = 'button'
    const preview = document.createElement('span'); preview.className = 'rove-markdown-technical-preview'; preview.setAttribute('aria-busy', 'true')
    const title = document.createElement('span')
    const present = () => {
      const { options, container } = widget
      presentMarkdownContainer(host, container)
      const label = options.text(entry.inline ? 'Inline formula' : entry.kind === 'math' ? 'Math formula' : 'Mermaid diagram')
      const editLabel = options.text(entry.inline ? 'Edit inline formula' : entry.kind === 'math' ? 'Edit formula' : 'Edit diagram')
      host.setAttribute('aria-label', label); title.textContent = label
      button.setAttribute('aria-label', editLabel); button.title = editLabel; button.disabled = view.state.readOnly
      if (!entry.inline) { button.textContent = editLabel; button.hidden = view.state.readOnly }
      if (pending && !preview.childElementCount) preview.textContent = options.text('Rendering preview…')
      if (failed) {
        preview.textContent = options.text('Preview unavailable. Your source is retained.')
        if (!entry.inline) {
          const details = document.createElement('details'), summary = document.createElement('summary'), source = document.createElement('pre')
          summary.textContent = options.text('Show error details'); source.textContent = failure instanceof Error ? options.text(failure.message as MessageKey) : String(failure)
          details.append(summary, source); preview.append(details)
        }
      }
    }
    button.onmousedown = event => event.preventDefault()
    button.onclick = () => {
      if (!live || !host.isConnected || view.state.readOnly) return
      const container = widget.container, from = view.posAtDOM(host) + (container ? container.to - container.from : 0)
      if (view.state.doc.sliceString(from, from + entry.raw.length) !== entry.raw) return
      view.dispatch({ selection: { anchor: from }, scrollIntoView: true }); view.focus()
    }
    if (entry.inline) { button.append(preview); host.append(button) }
    else { const header = document.createElement('figcaption'); header.append(title, button); host.append(header, preview) }
    const observer = new ResizeObserver(() => { if (live && host.isConnected) view.requestMeasure() }); observer.observe(host)
    const render = () => {
      clearTimeout(timer)
      const revision = ++generation, theme = widget.options.theme
      pending = true; failed = false; preview.setAttribute('aria-busy', 'true'); present()
      timer = setTimeout(() => {
        void technicalMarkup(entry, theme).then(html => {
          if (!live || revision !== generation) return
          pending = false; preview.classList.remove('rove-markdown-technical-error')
          preview.innerHTML = html; preview.setAttribute('aria-busy', 'false'); view.requestMeasure()
        }).catch(error => {
          if (!live || revision !== generation) return
          pending = false; failed = true; failure = error
          preview.setAttribute('aria-busy', 'false'); preview.classList.add('rove-markdown-technical-error'); present(); view.requestMeasure()
        })
      }, 30)
    }
    mounts.set(host, {
      update(next, currentView) {
        if (currentView !== view || next.entry.raw !== entry.raw || next.entry.source !== entry.source || next.entry.kind !== entry.kind || next.entry.inline !== entry.inline) return false
        const themeChanged = widget.options.theme !== next.options.theme
        widget = next; present()
        if (themeChanged && entry.kind !== 'math') render()
        return true
      },
      dispose() { live = false; generation++; clearTimeout(timer); observer.disconnect() },
    })
    render()
    return host
  }
  updateDOM(element: HTMLElement, view: EditorView) { return mounts.get(element)?.update(this, view) ?? false }
  destroy(element: HTMLElement) { mounts.get(element)?.dispose(); mounts.delete(element) }
  ignoreEvent() { return true }
}

class ParserFailure extends WidgetType {
  constructor(readonly text: string) { super() }
  toDOM() { const element = document.createElement('div'); element.className = 'rove-markdown-technical-error'; element.setAttribute('role', 'alert'); element.textContent = this.text; return element }
  eq(other: ParserFailure) { return other.text === this.text }
}
interface TechnicalState { entries: MarkdownTechnical[]; decorations: DecorationSet; error?: boolean }
/** Multiline replacements must be supplied directly by a StateField, before
 * CodeMirror computes its viewport. Parsing never serializes or writes a file. */
export function markdownTechnicalPresentation(configuration: MarkdownOptions<MarkdownTechnicalOptions>): { extensions: Extension; covers(state: EditorState, from: number, to: number): boolean; changed(update: ViewUpdate): boolean } {
  const decorate = (state: EditorState, entries: MarkdownTechnical[]) => {
    const options = markdownOptions(configuration, state), source = state.doc.toString()
    return Decoration.set(entries.flatMap(entry => {
    // Keep the caret's source visible across focus changes. Expanding a multiline
    // preview on focus would move the content during pointer hit testing.
    const editing = !state.readOnly && state.selection.ranges.some(range => range.from <= state.doc.lineAt(entry.to).to && range.to >= state.doc.lineAt(entry.from).from)
    if (!editing) {
      const container = !entry.inline ? markdownContainer(state, entry.from, source) : undefined
      return [Decoration.replace({ widget: new TechnicalWidget(entry, options, container, state.readOnly), block: !entry.inline }).range(container?.from ?? entry.from, entry.to)]
    }
    const lines = []
    for (let at = state.doc.lineAt(entry.from).number; at <= state.doc.lineAt(entry.to).number; at++) lines.push(Decoration.line({ class: 'rove-markdown-technical-source' }).range(state.doc.line(at).from))
    return lines
    }), true)
  }
  const field = StateField.define<TechnicalState>({
    create: () => ({ entries: [], decorations: Decoration.none }),
    update(value, transaction) {
      if (transaction.startState.field(field, false) && markdownOptions(configuration, transaction.state) === markdownOptions(configuration, transaction.startState) && !transaction.docChanged && !transaction.selection && !transaction.effects.some(effect => effect.is(parsed)) && transaction.startState.readOnly === transaction.state.readOnly && syntaxTree(transaction.state) === syntaxTree(transaction.startState)) return value
      let { entries, error } = value
      if (transaction.docChanged) entries = entries.flatMap(entry => {
        const from = transaction.changes.mapPos(entry.from, 1), to = transaction.changes.mapPos(entry.to, -1)
        return to >= from && transaction.newDoc.sliceString(from, to) === entry.raw ? [{ ...entry, from, to }] : []
      })
      for (const effect of transaction.effects) {
        if (effect.is(parsed) && effect.value.doc === transaction.state.doc) { entries = effect.value.entries; error = effect.value.error }
      }
      return { entries, error, decorations: error ? Decoration.set([Decoration.widget({ widget: new ParserFailure(markdownOptions(configuration, transaction.state).text('Preview unavailable. Your source is retained.')), block: true }).range(0)]) : decorate(transaction.state, entries) }
    },
    provide: field => EditorView.decorations.from(field, value => value.decorations),
  })
  return { covers: (state: EditorState, from: number, to: number) => state.field(field, false)?.entries.some(entry => from >= entry.from && to <= entry.to) ?? false,
    changed: (update: ViewUpdate) => update.state.field(field).entries !== update.startState.field(field, false)?.entries,
    extensions: [field, ViewPlugin.fromClass(class {
    private timer?: ReturnType<typeof setTimeout>
    private closed = false
    private worker?: Worker
    private loading?: Promise<void>
    private pending?: Text
    constructor(view: EditorView) { this.schedule(view) }
    update(update: ViewUpdate) { if (update.docChanged) this.schedule(update.view) }
    schedule(view: EditorView) {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => {
        if (this.closed) return
        if (view.composing) { this.schedule(view); return }
        void this.parse(view)
      }, 120)
    }
    async parse(view: EditorView) {
      if (this.pending) return
      const doc = view.state.doc, source = doc.toString()
      if (!hasMarkdownTechnical(source)) { view.dispatch({ effects: parsed.of({ doc, entries: [] }) }); return }
      try {
        this.loading ??= (async () => {
          const { default: source } = await import('rove:markdown-technical-worker')
          if (this.closed) return
          const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
          try { this.worker = new Worker(url) } finally { URL.revokeObjectURL(url) }
          this.worker.onmessage = (event: MessageEvent<{ entries?: MarkdownTechnical[]; error?: boolean }>) => {
            const pending = this.pending; this.pending = undefined
            if (this.closed || !pending) return
            if (view.state.doc === pending) view.dispatch({ effects: parsed.of({ doc: pending, entries: event.data.entries ?? [], error: event.data.error }) })
            else this.schedule(view)
          }
          this.worker.onerror = event => {
            event.preventDefault(); const pending = this.pending; this.pending = undefined
            this.worker?.terminate(); this.worker = undefined; this.loading = undefined
            if (!this.closed && pending === view.state.doc) view.dispatch({ effects: parsed.of({ doc: pending, entries: [], error: true }) })
            else if (!this.closed) this.schedule(view)
          }
        })()
        await this.loading
        if (this.closed || !this.worker || view.state.doc !== doc) return
        this.pending = doc; this.worker.postMessage(source)
      } catch {
        this.loading = undefined; this.pending = undefined
        if (!this.closed && view.state.doc === doc) view.dispatch({ effects: parsed.of({ doc, entries: [], error: true }) })
      }
    }
    destroy() { this.closed = true; clearTimeout(this.timer); this.worker?.terminate(); this.worker = undefined }
  }), EditorView.theme({
    '.rove-markdown-technical-source': { fontFamily: 'ui-monospace, monospace' },
    // CodeMirror measures block-widget bounds, excluding collapsed margins.
    // Vertical spacing belongs inside those bounds for correct pointer mapping.
    '.rove-markdown-technical': { margin: '0', padding: '16px 0', boxSizing: 'border-box', minWidth: '0', maxWidth: '100%', whiteSpace: 'normal' },
    '.rove-markdown-technical figcaption': { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', color: 'var(--dsw-alias-label-secondary)', font: '11px system-ui' },
    '.rove-markdown-technical button': { font: 'inherit', color: 'inherit', background: 'transparent', border: '0', padding: '3px', cursor: 'pointer' },
    '.rove-markdown-technical-preview': { display: 'block', maxWidth: '100%', overflowX: 'auto', paddingBlock: '8px' },
    '.rove-markdown-technical-preview svg': { display: 'block', maxWidth: '100%', height: 'auto', marginInline: 'auto' },
    '.rove-markdown-technical-preview .katex-display': { margin: '0' },
    '.rove-markdown-technical-error': { font: '12px/1.6 system-ui', color: 'var(--dsw-alias-label-secondary)' },
    '.rove-markdown-technical-error pre': { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: '180px', overflow: 'auto' },
    '.rove-markdown-formula-inline': { display: 'inline', margin: '0', padding: '0' },
    '.rove-markdown-formula-inline .rove-markdown-technical-preview': { display: 'inline', padding: '0' },
  })] }
}
