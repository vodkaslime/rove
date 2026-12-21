import { markdownOptions, type MarkdownOptions } from './markdown-configuration.js'
import { markdownContainer, presentMarkdownContainer, sameMarkdownContainer, type MarkdownContainer } from './markdown-containers.js'
import { EditorSelection, StateEffect, StateField, Text, type EditorState, type Extension } from '@codemirror/state'
import { syntaxTree } from '@codemirror/language'
import { isolateHistory, undo, redo } from '@codemirror/commands'
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet } from '@codemirror/view'
import { markdownToHTML } from '@blocknote/core'
import DOMPurify from 'dompurify'
import type { MessageKey } from '@rove/runtime/i18n'
import { alignTableColumn, editTableCell, pasteTableCells, readMarkdownTable, tableAlignment, tableColumn, tableRow, tableColumnWeights, tableWidthWeights, setTableColumnWeights, resizeTableColumn, type MarkdownTable, type TableEdit, type TableSpan } from '../shared/markdown-tables.js'

import { markdownFormatTransaction, markdownFormattingState, type MarkdownFormat } from './markdown-format.js'
import { tableCellChange, tableCellInput, tableInputPosition } from './markdown-table-selection.js'
import { MarkdownMediaOwner, type MarkdownMediaOptions } from './markdown-media.js'
import { markdownMediaIndexes, type MarkdownTableLink } from './markdown-media-index.js'
import { allowedDocumentHref } from './document-link-policy.js'
import type { MarkdownMediaResource } from '../shared/markdown-resources.js'

export const tableMessages = ['Column width (%)', 'Equal column widths', 'Resize column {column}', 'Insert cell line break', 'Select complete words or prose to apply this Markdown format.', 'Text formatting', 'Bold selection', 'Italic selection', 'Strikethrough selection', 'Inline code selection', 'Insert or edit link', 'Markdown table', 'Table actions', 'Edit table source', 'Edit table visually', 'Row {row}, column {column}', 'Insert table', 'Insert row above', 'Insert row below', 'Delete row', 'Move row up', 'Move row down', 'Insert column before', 'Insert column after', 'Delete column', 'Move column left', 'Move column right', 'Column alignment', 'Default alignment', 'Align left', 'Align center', 'Align right', 'Paste up to 100 rows and 100 columns at once.'] as const satisfies readonly MessageKey[]
type Options = MarkdownMediaOptions & { text(key: MessageKey): string; editLink?(view: EditorView): void; followLink?(position: number, view: EditorView): void; attachFiles?(files: File[], view: EditorView, at: number): void }
const visual = StateEffect.define<number | undefined>({ map: (value, changes) => value === undefined ? undefined : changes.mapPos(value, 1) })
const refresh = StateEffect.define<null>()
interface Tables { entries: MarkdownTable[]; decorations: DecorationSet }
const mounts = new WeakMap<HTMLElement, TableDOM>()
// Preserve the user's editing surface when only theme, language or preferences
// reconfigure presentation. Source-mode navigation/search can still expose text.
const visualTable = StateField.define<number | undefined>({
  create(state) { const selection = state.selection.main; return selection.empty ? markdownTables(state).find(entry => selection.from >= entry.from && selection.to <= entry.to)?.from : undefined },
  update(value, transaction) {
    let active = value === undefined ? undefined : transaction.changes.mapPos(value, 1)
    if (transaction.selection && !transaction.isUserEvent('undo') && !transaction.isUserEvent('redo') && !transaction.isUserEvent('input.format') && !transaction.isUserEvent('input.link')) active = undefined
    for (const effect of transaction.effects) if (effect.is(visual)) active = effect.value
    return active
  },
})

export function markdownTables(state: EditorState): MarkdownTable[] {
  const source = state.doc.toString(), entries: MarkdownTable[] = [], frontmatter = /^(?:\ufeff)?---\n[\s\S]*?\n(?:---|\.\.\.)(?:\n|$)/.exec(source)?.[0].length ?? 0
  syntaxTree(state).iterate({ enter(node) {
    if (node.name !== 'Table' || node.from < frontmatter) return
    const spans: TableSpan[] = []
    for (let child = node.node.firstChild; child; child = child.nextSibling) if (child.name === 'TableHeader' || child.name === 'TableRow' || child.name === 'TableDelimiter' && source.slice(child.from, child.to).includes('-')) spans.push({ from: child.from, to: child.to })
    const table = readMarkdownTable(source, spans)
    if (table) entries.push(table)
    return false
  } })
  return entries
}

class SourceButton extends WidgetType {
  constructor(readonly entry: MarkdownTable, readonly options: Options) { super() }
  eq(other: SourceButton) { return this.entry.from === other.entry.from && this.options === other.options }
  toDOM(view: EditorView) {
    const element = document.createElement('div'), button = document.createElement('button'); element.className = 'rove-markdown-table-source'
    button.type = 'button'; button.textContent = this.options.text('Edit table visually')
    button.onclick = () => { const from = view.posAtDOM(element); view.dispatch({ effects: visual.of(from) }) }
    element.append(button); return element
  }
  ignoreEvent() { return true }
}
class TableWidget extends WidgetType {
  constructor(readonly entry: MarkdownTable, readonly options: Options, readonly resources: MarkdownMediaResource[], readonly links: MarkdownTableLink[], readonly container?: MarkdownContainer, readonly reading = false) { super() }
  eq(other: TableWidget) { return this.entry.from === other.entry.from && this.entry.raw === other.entry.raw && this.options === other.options && this.reading === other.reading && JSON.stringify(this.resources) === JSON.stringify(other.resources) && JSON.stringify(this.links) === JSON.stringify(other.links) && sameMarkdownContainer(this.container, other.container) }
  toDOM(view: EditorView) { const mounted = new TableDOM(view, this.entry, this.options, this.resources, this.links); mounts.set(mounted.host, mounted); presentMarkdownContainer(mounted.host, this.container); return mounted.host }
  updateDOM(element: HTMLElement) { const updated = mounts.get(element)?.update(this.entry, this.options, this.resources, this.links) ?? false; if (updated) presentMarkdownContainer(element, this.container); return updated }
  destroy(element: HTMLElement) { mounts.get(element)?.destroy(); mounts.delete(element) }
  ignoreEvent() { return true }
}

class TableDOM {
  readonly host = document.createElement('div')
  private alive = true
  private selected = { row: 0, column: 0 }
  private typing = false
  private fields: { row: number; column: number; input: HTMLTextAreaElement; preview: HTMLDivElement; links: MarkdownTableLink[]; media: ReturnType<MarkdownMediaOwner['widget']>[]; previewKey?: string; projection?: { source: string; value: string; offsets: number[] }; edit?: { prefix: string; suffix: string; source: string; value: string; offsets: number[] } }[] = []
  private readonly media: MarkdownMediaOwner
  private actions: { element: HTMLButtonElement; disabled(): boolean }[] = []
  private alignment = document.createElement('select')
  private columnWidth = document.createElement('input')
  private columns: HTMLTableColElement[] = []
  private resizers: HTMLButtonElement[] = []
  private resizing?: { doc: EditorState['doc']; cancel(): void }
  private status = document.createElement('span')
  private observer: ResizeObserver
  private formats = document.createElement('div')
  private formatButtons: { kind: Exclude<MarkdownFormat, 'heading'>; button: HTMLButtonElement }[] = []
  private composing = false
  private readonly labels: (() => void)[] = []
  private label(update: () => void) { this.labels.push(update); update() }
  private readonly editMediaSource = (_view: EditorView, resource: MarkdownMediaResource) => {
    if (!this.current()) return
    this.view.dispatch({ selection: { anchor: resource.from, head: resource.to }, effects: visual.of(this.entry.from) })
    this.focusSelection()
  }
  private statusKey?: MessageKey
  private showStatus(key?: MessageKey) { this.statusKey = key; this.status.textContent = key ? this.options.text(key) : '' }
  constructor(private readonly view: EditorView, private entry: MarkdownTable, private options: Options, private resources: MarkdownMediaResource[], private links: MarkdownTableLink[]) {
    this.media = new MarkdownMediaOwner({ ...options, editSource: this.editMediaSource }, () => true)
    const host = this.host; host.className = 'rove-markdown-table'; host.contentEditable = 'false'; host.dataset.markdownTable = ''; this.label(() => host.setAttribute('aria-label', this.options.text('Markdown table')))
    const toolbar = document.createElement('div'); toolbar.className = 'rove-markdown-table-tools'
    const details = document.createElement('details'), summary = document.createElement('summary'), menu = document.createElement('div')
    this.label(() => { summary.textContent = this.options.text('Table actions') }); menu.className = 'rove-markdown-table-menu'; details.append(summary, menu)
    const action = (key: MessageKey, run: () => void, disabled = () => false) => {
      const element = document.createElement('button'); element.type = 'button'; this.label(() => { element.textContent = this.options.text(key) })
      element.onclick = () => { details.open = false; run() }; menu.append(element); this.actions.push({ element, disabled })
    }
    for (const [key, operation] of [['Insert row above', 'before'], ['Insert row below', 'after'], ['Move row up', 'up'], ['Move row down', 'down'], ['Delete row', 'delete']] as const) {
      action(key, () => {
        const { row, column } = this.selected, next = operation === 'after' ? row === 0 ? 2 : row + 1 : operation === 'before' ? Math.max(2, row) : operation === 'up' ? row - 1 : operation === 'down' ? row + 1 : Math.min(row, this.entry.rows.length - 2)
        this.apply(tableRow(this.entry, row, operation), { row: Math.max(0, next === 1 ? 0 : next), column })
      }, () => this.selected.row === 0 && ['delete', 'up', 'down'].includes(operation) || operation === 'up' && this.selected.row === 2 || operation === 'down' && this.selected.row === this.entry.rows.length - 1)
    }
    menu.append(document.createElement('hr'))
    for (const [key, operation] of [['Insert column before', 'before'], ['Insert column after', 'after'], ['Move column left', 'left'], ['Move column right', 'right'], ['Delete column', 'delete']] as const) {
      action(key, () => {
        const { row, column } = this.selected, next = operation === 'after' || operation === 'right' ? column + 1 : operation === 'left' ? column - 1 : operation === 'delete' ? Math.min(column, this.entry.columns - 2) : column
        this.apply(tableColumn(this.entry, column, operation), { row, column: next })
      }, () => operation === 'delete' && this.entry.columns === 1 || operation === 'left' && this.selected.column === 0 || operation === 'right' && this.selected.column === this.entry.columns - 1)
    }
    const widthLabel = document.createElement('label'); widthLabel.className = 'rove-markdown-column-width'
    const widthText = document.createTextNode(''); widthLabel.append(widthText, this.columnWidth)
    this.label(() => { widthText.textContent = this.options.text('Column width (%)') })
    this.columnWidth.type = 'number'; this.columnWidth.min = '1'; this.columnWidth.max = '99'; this.columnWidth.step = '1'
    this.columnWidth.onchange = () => this.apply(resizeTableColumn(this.entry, this.selected.column, this.columnWidth.valueAsNumber))
    menu.append(widthLabel)
    action('Equal column widths', () => this.apply(setTableColumnWeights(this.entry, Array.from({ length: this.entry.columns }, () => 3))))
    this.label(() => this.alignment.setAttribute('aria-label', this.options.text('Column alignment')))
    for (const [value, key] of [['default', 'Default alignment'], ['left', 'Align left'], ['center', 'Align center'], ['right', 'Align right']] as const) { const option = document.createElement('option'); option.value = value; this.label(() => { option.textContent = this.options.text(key) }); this.alignment.append(option) }
    this.alignment.onchange = () => this.apply(alignTableColumn(this.entry, this.selected.column, this.alignment.value as Parameters<typeof alignTableColumn>[2]), this.selected)
    const source = document.createElement('button'); source.type = 'button'; this.label(() => { source.textContent = this.options.text('Edit table source') }); source.onclick = () => {
      if (!this.current()) return
      details.open = false
      const cell = this.entry.rows[this.selected.row]?.cells[this.selected.column]
      view.dispatch({ effects: visual.of(undefined), selection: { anchor: cell?.contentFrom ?? this.entry.from }, scrollIntoView: true }); view.focus()
    }
    this.formats.className = 'rove-markdown-table-format'; this.formats.setAttribute('role', 'toolbar'); this.label(() => this.formats.setAttribute('aria-label', this.options.text('Text formatting')))
    const inline = (label: MessageKey, symbol: string, shortcut: string, run: () => void) => {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = symbol
      this.label(() => { button.setAttribute('aria-label', this.options.text(label)); button.title = this.options.text(label) }); button.setAttribute('aria-keyshortcuts', shortcut)
      button.onpointerdown = event => { if (event.button === 0) event.preventDefault() }
      button.onclick = run; this.formats.append(button); return button
    }
    for (const [kind, label, symbol, shortcut] of [['bold', 'Bold selection', 'B', 'Control+B Meta+B'], ['italic', 'Italic selection', 'I', 'Control+I Meta+I'], ['strike', 'Strikethrough selection', 'S', 'Control+Shift+X Meta+Shift+X'], ['code', 'Inline code selection', '‹›', 'Control+E Meta+E']] as const) {
      const button = inline(label, symbol, shortcut, () => this.format(kind)); button.dataset.format = kind; this.formatButtons.push({ kind, button })
    }
    {
      const link = inline('Insert or edit link', '', 'Control+K Meta+K', () => this.link())
      this.label(() => { link.hidden = !this.options.editLink })
      link.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m10 13 4-4m-6 7-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 1 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 1)"/></svg>'
    }
    inline('Insert cell line break', '↵', 'Shift+Enter', () => this.lineBreak())
    this.formats.onkeydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.focusSelection(); return }
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      const buttons = [...this.formats.querySelectorAll('button')], index = buttons.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + buttons.length) % buttons.length
      buttons[next]!.focus(); event.preventDefault(); event.stopPropagation()
    }
    toolbar.append(details, this.alignment, source, this.formats); this.label(() => { toolbar.hidden = view.state.readOnly }); host.append(toolbar)
    const layoutTools = () => {
      const destination = host.clientWidth < 360 ? menu : toolbar
      if (this.alignment.parentElement === destination) return
      const focused = document.activeElement === this.alignment ? this.alignment : document.activeElement === source ? source : undefined
      if (focused && destination === menu) details.open = true
      destination.append(this.alignment, source)
      focused?.focus({ preventScroll: true })
    }
    const scroller = document.createElement('div'); scroller.className = 'rove-markdown-table-scroll'
    const table = document.createElement('table'), head = document.createElement('thead'), body = document.createElement('tbody'), columns = document.createElement('colgroup')
    this.columns = Array.from({ length: entry.columns }, () => document.createElement('col')); columns.append(...this.columns)
    table.style.setProperty('--rove-markdown-table-columns', String(entry.columns)); table.append(columns, head, body); scroller.append(table); host.append(scroller)
    this.entry.rows.forEach((row, rowIndex) => {
      if (rowIndex === 1) return
      const tr = document.createElement('tr'); (rowIndex === 0 ? head : body).append(tr)
      for (let column = 0; column < entry.columns; column++) {
        const cell = document.createElement(rowIndex === 0 ? 'th' : 'td'), input = document.createElement('textarea'), preview = document.createElement('div')
        if (rowIndex === 0) cell.setAttribute('scope', 'col')
        cell.dataset.row = String(rowIndex); cell.dataset.column = String(column); input.rows = 1; input.spellcheck = false; preview.tabIndex = 0; preview.className = 'rove-markdown-cell-preview'
        const field: TableDOM['fields'][number] = { row: rowIndex, column, input, preview, media: [], links: [] }
        this.label(() => {
          const label = this.options.text('Row {row}, column {column}').replace('{row}', String(rowIndex === 0 ? 1 : rowIndex)).replace('{column}', String(column + 1))
          input.setAttribute('aria-label', label); preview.setAttribute('aria-label', label)
        })
        const edit = () => { if (view.state.readOnly) return; this.select(rowIndex, column); cell.dataset.editing = ''; input.focus(); input.select() }
        preview.onfocus = () => { if (!field.media.length && !field.links.length) edit() }
        preview.onkeydown = event => {
          if (event.target === preview && ['Enter', ' '].includes(event.key)) { event.preventDefault(); event.stopPropagation(); edit() }
        }
        preview.onclick = event => {
          if (!(event.target instanceof Element) || event.target.closest('button,a,audio,video,iframe,input') || view.state.readOnly) return
          edit()
        }
        input.onfocus = () => { if (view.state.readOnly) return; this.select(rowIndex, column); cell.dataset.editing = ''; host.dataset.formatting = ''; this.size(input) }
        input.onblur = () => { delete cell.dataset.editing }
        input.addEventListener('compositionstart', () => { this.composing = true })
        input.addEventListener('compositionend', () => { this.composing = false })
        input.onselect = () => this.updateFormats()
        input.onkeyup = () => this.updateFormats()
        input.oninput = () => {
          const current = this.entry.rows[rowIndex]?.cells[column], value = input.value
          const padding = field.edit && current?.raw === field.edit.source ? field.edit : {
            prefix: current ? current.raw.slice(0, current.contentFrom - current.from) : ' ',
            suffix: current ? current.raw.slice(current.contentTo - current.from) : ' ',
          }
          const previous = this.fieldSource(field), oldSource = current?.raw.slice(padding.prefix.length, current.raw.length - padding.suffix.length) ?? ''
          const changed = tableCellChange(oldSource, previous ?? { value: '', offsets: [0] }, value), encoded = changed.source
          // Padding is captured for this editing session. Re-trimming after each
          // key would consume a just-typed space and join subsequent words.
          const suffix = !padding.suffix && (/\\+$/.exec(encoded)?.[0].length ?? 0) % 2 ? ' ' : padding.suffix
          const source = padding.prefix + encoded + suffix
          field.edit = { ...padding, source, value, offsets: changed.offsets }
          this.apply(current ? [{ from: current.from, to: current.to, insert: source }] : editTableCell(this.entry, rowIndex, column, value), undefined, true)
          this.size(input)
        }
        input.onkeydown = event => {
          if (event.isComposing || this.composing) return
          const key = event.key.toLowerCase(), mod = event.ctrlKey || event.metaKey
          const format = mod && !event.altKey ? key === 'b' ? 'bold' : key === 'i' ? 'italic' : key === 'e' ? 'code' : key === 'x' && event.shiftKey ? 'strike' : undefined : undefined
          if (format) { event.preventDefault(); event.stopPropagation(); this.format(format); return }
          if (mod && key === 'k' && this.options.editLink) { event.preventDefault(); event.stopPropagation(); this.link(); return }
          if (event.shiftKey && event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); this.lineBreak(); return }
          if (event.altKey && event.key === 'F10') { event.preventDefault(); event.stopPropagation(); this.syncSelection(); this.formats.querySelector('button')?.focus(); return }
          if (event.key === 'Escape') { event.preventDefault(); details.open = false; delete cell.dataset.editing; summary.focus(); return }
          if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) { event.preventDefault(); event.stopPropagation(); if (event.shiftKey || event.key.toLowerCase() === 'y') redo(view); else undo(view); this.focusSelection(); return }
          if (event.key !== 'Tab' && event.key !== 'Enter') return
          event.preventDefault(); event.stopPropagation()
          const index = this.fields.findIndex(field => field.input === input), delta = event.key === 'Tab' ? event.shiftKey ? -1 : 1 : event.shiftKey ? -this.entry.columns : this.entry.columns
          const next = this.fields[index + delta]
          if (next) next.preview.focus()
          else if (index + delta >= this.fields.length) this.apply(tableRow(this.entry, this.entry.rows.length === 2 ? 0 : this.entry.rows.length - 1, 'after'), { row: this.entry.rows.length, column: event.key === 'Tab' ? 0 : column })
          else { details.open = false; summary.focus() }
        }
        input.onpaste = event => {
          const clipboard = event.clipboardData, plain = clipboard?.getData('text/plain') ?? '', html = clipboard?.getData('text/html') ?? ''
          if (clipboard?.files.length) {
            event.preventDefault(); event.stopPropagation()
            if (this.options.attachFiles && this.syncSelection()) this.options.attachFiles([...clipboard.files], view, view.state.selection.main.to)
            return
          }
          let matrix: string[][] | undefined
          if (/<table\b/i.test(html)) {
            const parsed = new DOMParser().parseFromString(html, 'text/html'), rows = [...parsed.querySelector('table')?.rows ?? []]
            if (rows.length && !parsed.querySelector('[rowspan], [colspan]')) matrix = rows.map(row => [...row.children].filter(cell => cell.matches('td,th')).map(cell => cell.textContent ?? ''))
          }
          if (!matrix && /[\t\n\r]/.test(plain)) matrix = plain.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map(row => row.split('\t'))
          if (!matrix) return
          event.preventDefault(); event.stopPropagation()
          if (matrix.length > 100 || matrix.some(row => row.length > 100)) { this.showStatus('Paste up to 100 rows and 100 columns at once.'); return }
          this.apply(pasteTableCells(this.entry, rowIndex, column, matrix), { row: rowIndex, column })
        }
        cell.ondragover = event => { if (event.dataTransfer?.types.includes('Files')) { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = this.current() ? 'copy' : 'none' } }
        cell.ondrop = event => {
          if (!event.dataTransfer?.files.length) return
          event.preventDefault(); event.stopPropagation()
          if (!this.current() || !this.options.attachFiles) return
          const target = this.entry.rows[rowIndex]?.cells[column]
          if (!target) return
          this.select(rowIndex, column)
          const at = document.activeElement === input && this.syncSelection() ? view.state.selection.main.to : target.contentTo
          this.options.attachFiles([...event.dataTransfer.files], view, at)
        }
        this.fields.push(field); cell.append(preview, input); tr.append(cell)
        if (rowIndex === 0 && column < entry.columns - 1) this.addResizer(cell, column, table)
      }
    })
    this.status.setAttribute('role', 'status'); host.append(this.status)
    // Keep the toolbar stable while focus moves from a cell to its controls or
    // another link in this table. A fresh link/media focus does not open it.
    host.addEventListener('focusout', event => {
      if (!(event.relatedTarget instanceof Node) || !host.contains(event.relatedTarget)) delete host.dataset.formatting
    })
    host.addEventListener('keydown', event => { if (event.key === 'Escape' && !event.isComposing) { details.open = false } })
    this.observer = new ResizeObserver(() => { if (this.alive && host.isConnected) { layoutTools(); view.requestMeasure() } }); this.observer.observe(host)
    this.update(entry, options)
  }
  private showWidths(weights: number[]) {
    const total = weights.reduce((a, b) => a + b, 0)
    this.columns.forEach((column, index) => { column.style.width = (weights[index]! / total * 100) + '%' })
    this.resizers.forEach((button, index) => {
      button.hidden = this.view.state.readOnly
      button.setAttribute('aria-valuenow', String(Math.round(weights[index]! / (weights[index]! + weights[index + 1]!) * 100)))
    })
    this.columnWidth.value = String(Math.round(weights[this.selected.column]! / total * 100))
    this.columnWidth.disabled = this.view.state.readOnly || weights.length < 2
  }
  private addResizer(cell: HTMLElement, column: number, table: HTMLTableElement) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'rove-markdown-column-resize'
    button.setAttribute('role', 'separator'); button.setAttribute('aria-orientation', 'vertical')
    this.label(() => button.setAttribute('aria-label', this.options.text('Resize column {column}').replace('{column}', String(column + 1))))
    button.onfocus = () => { if (this.current()) this.select(0, column) }
    button.setAttribute('aria-valuemin', '5'); button.setAttribute('aria-valuemax', '95')
    const changed = (weights: number[], fraction: number) => {
      const next = [...weights], pair = weights[column]! + weights[column + 1]!
      next[column] = pair * Math.max(.05, Math.min(.95, fraction)); next[column + 1] = pair - next[column]!
      return next
    }
    button.onkeydown = event => {
      if (event.key === 'Escape' && this.resizing) { event.preventDefault(); event.stopPropagation(); this.resizing.cancel(); return }
      if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
        event.preventDefault(); event.stopPropagation(); if (event.shiftKey || event.key.toLowerCase() === 'y') redo(this.view); else undo(this.view); return
      }
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || !this.current()) return
      event.preventDefault(); event.stopPropagation(); this.select(0, column)
      const weights = tableColumnWeights(this.entry), fraction = weights[column]! / (weights[column]! + weights[column + 1]!)
      const next = event.key === 'Home' ? .05 : event.key === 'End' ? .95 : fraction + (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? .1 : .02)
      this.apply(setTableColumnWeights(this.entry, tableWidthWeights(changed(weights, next))))
    }
    button.onpointerdown = event => {
      if (event.button !== 0 || !this.current()) return
      event.preventDefault(); event.stopPropagation(); this.resizing?.cancel(); this.select(0, column); button.focus()
      const start = event.clientX, weights = tableColumnWeights(this.entry), total = weights.reduce((a, b) => a + b, 0)
      const pair = weights[column]! + weights[column + 1]!, fraction = weights[column]! / pair, width = table.getBoundingClientRect().width * pair / total
      if (width <= 0) return
      const doc = this.view.state.doc; let active = true, moved = false, next = weights
      const finish = (commit: boolean) => {
        if (!active) return
        active = false; this.resizing = undefined; delete button.dataset.resizing
        if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId)
        button.onpointermove = button.onpointerup = button.onpointercancel = button.onlostpointercapture = null
        this.showWidths(tableColumnWeights(this.entry))
        if (commit && moved && this.view.state.doc === doc && this.current()) this.apply(setTableColumnWeights(this.entry, tableWidthWeights(next)))
      }
      this.resizing = { doc, cancel: () => finish(false) }; button.dataset.resizing = ''; button.setPointerCapture(event.pointerId)
      button.onpointermove = move => {
        if (move.pointerId !== event.pointerId || !active) return
        moved ||= Math.abs(move.clientX - start) >= 2
        next = changed(weights, fraction + (move.clientX - start) / width); this.showWidths(next)
      }
      button.onpointerup = up => { if (up.pointerId === event.pointerId) { up.preventDefault(); finish(true) } }
      button.onpointercancel = button.onlostpointercapture = () => finish(false)
    }
    cell.append(button); this.resizers.push(button)
  }
  private selectedField() { return this.fields.find(field => field.row === this.selected.row && field.column === this.selected.column) }
  private fieldSource(field: TableDOM['fields'][number]) {
    const cell = this.entry.rows[field.row]?.cells[field.column]
    if (!cell) return
    if (field.edit && field.edit.source === cell.raw) return { start: cell.from + field.edit.prefix.length, value: field.edit.value, offsets: field.edit.offsets }
    if (field.projection?.source !== cell.text) field.projection = { source: cell.text, ...tableCellInput(cell.text) }
    return { start: cell.contentFrom, ...field.projection }
  }
  private selectionState() {
    const field = this.selectedField(), projection = field && this.fieldSource(field)
    if (!field || !projection || projection.value !== field.input.value) return
    const from = projection.start + projection.offsets[field.input.selectionStart]!, to = projection.start + projection.offsets[field.input.selectionEnd]!
    return this.view.state.update({ selection: field.input.selectionDirection === 'backward' ? { anchor: to, head: from } : { anchor: from, head: to } }).state
  }
  private syncSelection() {
    if (!this.current() || this.composing) return false
    const state = this.selectionState()
    if (!state) return false
    this.view.dispatch({ selection: state.selection, effects: visual.of(this.entry.from) }); return true
  }
  private updateFormats() {
    const state = this.selectionState(), status = state && markdownFormattingState(state)
    for (const { kind, button } of this.formatButtons) button.setAttribute('aria-pressed', String(status?.[kind] ?? false))
  }
  private format(kind: Exclude<MarkdownFormat, 'heading'>) {
    if (!this.current() || this.composing) return
    const field = this.selectedField()
    if (field && field.input.value === '') {
      const marker = kind === 'bold' ? '**' : kind === 'italic' ? '*' : kind === 'strike' ? '~~' : '`'
      this.apply(editTableCell(this.entry, field.row, field.column, marker + marker))
      const cell = this.entry.rows[field.row]?.cells[field.column]
      if (cell?.text === marker + marker) this.focusSelection(EditorSelection.cursor(cell.contentFrom + marker.length))
      return
    }
    const state = this.selectionState(), transaction = state && markdownFormatTransaction(state, kind)
    if (!transaction) { this.showStatus('Select complete words or prose to apply this Markdown format.'); return }
    if (!this.syncSelection()) return
    this.view.dispatch({ ...transaction, effects: visual.of(this.entry.from) }); this.typing = false
    this.showStatus(); this.focusSelection()
  }
  private link() { if (this.syncSelection()) this.options.editLink?.(this.view) }
  private lineBreak() {
    if (!this.current() || this.composing) return
    const field = this.selectedField()
    if (!field) return
    field.input.parentElement!.dataset.editing = ''; field.input.focus(); field.input.setRangeText('\n', field.input.selectionStart, field.input.selectionEnd, 'end')
    this.typing = false; field.input.dispatchEvent(new Event('input', { bubbles: true })); this.typing = false; this.updateFormats()
  }
  focusSelection(selection = this.view.state.selection.main) {
    if (!this.current()) return false
    const field = this.fields.find(field => { const cell = this.entry.rows[field.row]?.cells[field.column]; return cell && selection.from >= cell.from && selection.to <= cell.to })
    if (!field) return false
    const projection = this.fieldSource(field)!
    field.input.parentElement!.dataset.editing = ''; field.input.focus()
    field.input.setSelectionRange(tableInputPosition(projection.offsets, selection.from - projection.start), tableInputPosition(projection.offsets, selection.to - projection.start), selection.anchor > selection.head ? 'backward' : 'forward')
    this.view.dispatch({ selection: EditorSelection.single(selection.anchor, selection.head), effects: visual.of(this.entry.from) }); this.updateFormats(); return true
  }
  private size(input: HTMLTextAreaElement) { input.style.height = 'auto'; input.style.height = Math.max(28, input.scrollHeight) + 'px' }
  private current() { return this.alive && this.host.isConnected && !this.view.state.readOnly && this.view.state.doc.sliceString(this.entry.from, this.entry.to) === this.entry.raw }
  private select(row: number, column: number) {
    if (row !== this.selected.row || column !== this.selected.column) this.typing = false
    this.selected = { row, column }; this.updateActions()
    if (!this.current()) return
    this.view.dispatch({ effects: visual.of(this.entry.from), selection: { anchor: this.entry.rows[row]?.cells[column]?.contentFrom ?? this.entry.from } })
  }
  private updateActions() {
    this.alignment.value = tableAlignment(this.entry, this.selected.column); this.alignment.disabled = this.view.state.readOnly
    this.actions.forEach(action => { action.element.disabled = action.disabled() || this.view.state.readOnly })
    if (!this.resizing) this.showWidths(tableColumnWeights(this.entry))
  }
  private apply(changes: TableEdit[], focus?: { row: number; column: number }, typing = false) {
    if (!changes.length || !this.current()) return
    const at = this.entry.from
    this.view.dispatch({ changes: changes.map(change => ({ ...change, insert: Text.of(change.insert.split('\n')) })), effects: visual.of(at), userEvent: typing ? 'input.type' : 'input.table', annotations: typing && this.typing ? [] : isolateHistory.of(typing ? 'before' : 'full') })
    // A Host/file-operation guard or the source size limit can reject a change.
    // Reflect the authoritative buffer rather than leaving unsaved DOM-only text.
    if (this.alive) this.update(this.entry, this.options)
    this.typing = typing
    this.showStatus()
    if (focus) {
      // Structural changes replace this widget. Resolve the new owner only after
      // CodeMirror has installed its DOM; never retain callbacks across lifetimes.
      const host = [...this.view.dom.querySelectorAll<HTMLElement>('[data-markdown-table]')].find(host => mounts.get(host)?.entry.from === at)
      const owner = host && mounts.get(host), field = owner?.fields.find(field => field.row === focus.row && field.column === focus.column)
      field?.preview.focus()
    }
  }
  private renderInline(field: TableDOM['fields'][number], from: number, to: number, resources: MarkdownMediaResource[], links: MarkdownTableLink[]): DocumentFragment {
    // Only maintained-parser ranges become live controls. Authored HTML cannot
    // supply a URL, event handler or local resource lease.
    const items = [
      ...links.map(link => ({ from: link.from, to: link.to, link, resource: undefined as MarkdownMediaResource | undefined })),
      ...resources.filter(resource => !links.some(link => resource.from >= link.from && resource.to <= link.to))
        .map(resource => ({ from: resource.from, to: resource.to, resource, link: undefined as MarkdownTableLink | undefined })),
    ].sort((a, b) => a.from - b.from).map(item => ({ ...item, marker: 'roveinline' + crypto.randomUUID().replaceAll('-', '') }))
    let source = this.view.state.doc.sliceString(from, to)
    for (const item of [...items].reverse()) source = source.slice(0, item.from - from) + item.marker + source.slice(item.to - from)
    const content = document.createElement('span')
    content.innerHTML = DOMPurify.sanitize(markdownToHTML(source), { ALLOWED_TAGS: ['strong', 'em', 's', 'del', 'code', 'br', 'a', 'span', 'img'], ALLOWED_ATTR: ['alt'], ALLOW_DATA_ATTR: false }) || '\u200b'
    for (const image of content.querySelectorAll('img')) image.replaceWith(document.createTextNode(image.alt || this.options.text('Image unavailable')))
    for (const item of items) {
      const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
      let node: Node | null
      while ((node = walker.nextNode())) {
        const text = node.textContent!, at = text.indexOf(item.marker)
        if (at < 0) continue
        let element: HTMLElement
        if (item.resource) {
          const widget = this.media.widget(item.resource); element = widget.toDOM(this.view); field.media.push(widget)
        } else {
          const link = item.link!, index = field.links.indexOf(link)
          element = document.createElement('a')
          element.append(this.renderInline(field, link.labelFrom, link.labelTo, resources.filter(resource => resource.from >= link.labelFrom && resource.to <= link.labelTo), []))
          if (this.options.followLink && allowedDocumentHref(link.href) && !/[\x00-\x1f]/.test(link.href)) {
            element.className = 'rove-markdown-cell-link'; element.setAttribute('role', 'link'); element.tabIndex = 0; element.title = link.href
            const follow = (event: Event) => {
              if (event.target instanceof Element && event.target.closest('button,input,audio,video')) return
              event.preventDefault(); event.stopPropagation()
              const current = field.links[index]
              if (current && this.alive && this.host.isConnected && this.view.state.doc.sliceString(current.from, current.to) === current.sourceText) this.options.followLink?.(current.from, this.view)
            }
            element.onclick = follow
            element.onkeydown = event => { if (event.target === element && event.key === 'Enter') follow(event) }
          }
        }
        const fragment = document.createDocumentFragment(); fragment.append(document.createTextNode(text.slice(0, at)), element, document.createTextNode(text.slice(at + item.marker.length)))
        node.parentNode!.replaceChild(fragment, node); break
      }
    }
    const result = document.createDocumentFragment(); result.append(...content.childNodes); return result
  }
  update(entry: MarkdownTable, options: Options, resources = this.resources, links = this.links) {
    if (this.resizing && this.resizing.doc !== this.view.state.doc) this.resizing.cancel()
    if (entry.rows.length !== this.entry.rows.length || entry.columns !== this.entry.columns) return false
    this.entry = entry; this.resources = resources; this.links = links; this.options = options
    for (const update of this.labels) update()
    this.showStatus(this.statusKey)
    this.media.configure({ ...options, editSource: this.editMediaSource }, this.view)
    for (const field of this.fields) {
      const cell = entry.rows[field.row]!.cells[field.column], value = cell?.text ?? ''
      if (field.edit?.source !== cell?.raw) field.edit = undefined
      const editable = this.fieldSource(field)?.value ?? ''
      if (field.input.value !== editable) { const { selectionStart, selectionEnd } = field.input; field.input.value = editable; if (field.input === document.activeElement) field.input.setSelectionRange(Math.min(selectionStart, editable.length), Math.min(selectionEnd, editable.length)) }
      const embedded = cell ? resources.filter(resource => resource.from >= cell.contentFrom && resource.to <= cell.contentTo) : []
      field.links = cell ? links.filter(link => link.from >= cell.contentFrom && link.to <= cell.contentTo) : []
      const key = JSON.stringify([value, embedded.map(({ from: _from, to: _to, ...content }) => content), field.links.map(({ from: _from, to: _to, labelFrom: _labelFrom, labelTo: _labelTo, ...content }) => content)])
      const retained = field.media.length === embedded.length && field.media.every((widget, index) => widget.updateResource(embedded[index]!))
      if (field.previewKey !== key || !retained) {
        for (const widget of field.media) widget.destroy()
        field.media = []
        field.preview.replaceChildren(cell ? this.renderInline(field, cell.contentFrom, cell.contentTo, embedded, field.links) : document.createTextNode('\u200b'))
        field.previewKey = key
        field.preview.setAttribute('role', embedded.length || field.links.length ? 'group' : 'button')
      }
      field.input.readOnly = this.view.state.readOnly
      field.input.parentElement!.style.textAlign = tableAlignment(entry, field.column) === 'default' ? 'left' : tableAlignment(entry, field.column)
    }
    this.updateActions(); return true
  }
  destroy() { this.resizing?.cancel(); this.composing = false; this.alive = false; this.observer.disconnect(); this.media.dispose() }
}

export function markdownTableEditing(state: EditorState): boolean {
  const active = state.field(visualTable, false), selection = state.selection.main
  return active !== undefined && markdownTables(state).some(entry => entry.from === active && selection.from >= entry.from && selection.to <= entry.to)
}

export function focusMarkdownTable(view: EditorView): boolean {
  for (const host of view.dom.querySelectorAll<HTMLElement>('[data-markdown-table]')) if (mounts.get(host)?.focusSelection()) return true
  return false
}

export function markdownTablePresentation(configuration: MarkdownOptions<Options>): { extensions: Extension; covers(state: EditorState, from: number, to: number): boolean } {
  const indexes = markdownMediaIndexes()
  const decorate = (state: EditorState, entries: MarkdownTable[], active?: number) => {
    const options = markdownOptions(configuration, state), media = indexes(state, options.path)
    const raw = state.doc.toString()
    return Decoration.set(entries.flatMap(entry => {
    if (entry.columns * entry.rows.length > 5000) return []
    const selected = !state.readOnly && state.selection.ranges.some(range => range.from <= entry.to && range.to >= entry.from)
    if (!selected || active === entry.from) return [Decoration.replace({ widget: new TableWidget(entry, options, media.table(state, entry.from, entry.to), media.tableLinks(state, entry.from, entry.to), markdownContainer(state, entry.rows[0]!.from, raw), state.readOnly), block: true }).range(entry.from, entry.to)]
    const source = [Decoration.widget({ widget: new SourceButton(entry, options), block: true, side: -1 }).range(entry.from)]
    for (let line = state.doc.lineAt(entry.from).number; line <= state.doc.lineAt(entry.to).number; line++) source.push(Decoration.line({ class: 'rove-md-table' }).range(state.doc.line(line).from))
    return source
    }), true)
  }
  const field = StateField.define<Tables>({
    create(state) { const entries = markdownTables(state); return { entries, decorations: decorate(state, entries, state.field(visualTable)) } },
    update(value, transaction) {
      if (transaction.startState.field(field, false) && markdownOptions(configuration, transaction.state) === markdownOptions(configuration, transaction.startState) && transaction.state.readOnly === transaction.startState.readOnly && !transaction.docChanged && !transaction.selection && !transaction.effects.some(effect => effect.is(refresh) || effect.is(visual))) return value
      const entries = transaction.docChanged || transaction.effects.some(effect => effect.is(refresh)) ? markdownTables(transaction.state) : value.entries
      return { entries, decorations: decorate(transaction.state, entries, transaction.state.field(visualTable)) }
    }, provide: field => EditorView.decorations.from(field, value => value.decorations),
  })
  return { covers: (state, from, to) => state.field(field, false)?.entries.some(entry => entry.columns * entry.rows.length <= 5000 && from >= entry.from && to <= entry.to) ?? false,
    extensions: [visualTable, field, EditorView.editorAttributes.compute([field, visualTable], (state): Record<string, string> => {
      const active = state.field(visualTable)
      return active !== undefined && state.field(field).entries.some(entry => entry.from === active && entry.columns * entry.rows.length <= 5000)
        ? { 'data-markdown-table-editing': 'true' } : {}
    }), ViewPlugin.fromClass(class {
      private timer?: ReturnType<typeof setTimeout>
      constructor(private view: EditorView) {}
      update(update: { state: EditorState; startState: EditorState }) {
        if (syntaxTree(update.state) === syntaxTree(update.startState)) return
        clearTimeout(this.timer); this.timer = setTimeout(() => this.view.dispatch({ effects: refresh.of(null) }), 0)
      }
      destroy() { clearTimeout(this.timer) }
    }), EditorView.theme({
      '&[data-markdown-table-editing] .cm-cursorLayer': { display: 'none' },
      '.rove-markdown-table': { margin: '0', padding: '12px 0', maxWidth: '100%', minWidth: '0', whiteSpace: 'normal', position: 'relative' },
      '.rove-markdown-table-tools': { display: 'flex', flexWrap: 'wrap', gap: '4px 12px', alignItems: 'center', minHeight: '28px', paddingBottom: '5px', position: 'relative', color: 'var(--dsw-alias-label-secondary)', font: '11px system-ui' },
      '.rove-markdown-table-format': { display: 'none', gap: '2px', alignItems: 'center', flexWrap: 'wrap' },
      '.rove-markdown-table[data-formatting] .rove-markdown-table-format': { display: 'flex' },
      '.rove-markdown-table-format button': { display: 'grid', placeItems: 'center', minWidth: '26px', height: '26px', borderRadius: '3px', padding: '2px 4px' },
      '.rove-markdown-table-format button:hover, .rove-markdown-table-format button:focus-visible, .rove-markdown-table-format button[aria-pressed=true]': { background: 'color-mix(in srgb, currentColor 10%, transparent)', outline: 'none' },
      '.rove-markdown-table-format button:focus-visible': { boxShadow: 'inset 0 0 0 1px currentColor' },
      '.rove-markdown-table-format [data-format=bold]': { fontWeight: '750' },
      '.rove-markdown-table-format [data-format=italic]': { fontStyle: 'italic' },
      '.rove-markdown-table-format [data-format=strike]': { textDecoration: 'line-through' },
      '.rove-markdown-table-tools[hidden]': { display: 'none' },
      '.rove-markdown-table-menu > select': { width: '100%', marginBlock: '6px' },
      '.rove-markdown-table button, .rove-markdown-table select, .rove-markdown-table-source button': { border: '0', background: 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer', padding: '4px 2px' },
      '.rove-markdown-table select': { maxWidth: '150px' },
      '.rove-markdown-table select option': { background: 'var(--dsw-alias-bg-base)' },
      '.rove-markdown-table details': { position: 'static' },
      '.rove-markdown-table summary': { cursor: 'pointer', listStyle: 'none', padding: '4px 0' },
      '.rove-markdown-table summary::after': { content: '" ▾"' },
      '.rove-markdown-table-menu': { position: 'absolute', top: '100%', left: '0', zIndex: '10', display: 'flex', flexDirection: 'column', width: '190px', maxWidth: '100%', boxSizing: 'border-box', maxHeight: '320px', overflowY: 'auto', padding: '6px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '5px', background: 'var(--dsw-alias-bg-base)', boxShadow: '0 8px 24px #0003' },
      '.rove-markdown-table-menu button': { textAlign: 'left', padding: '6px 8px', borderRadius: '3px' },
      '.rove-markdown-table-menu button:hover': { background: 'color-mix(in srgb, currentColor 8%, transparent)' },
      '.rove-markdown-table-menu button:disabled': { opacity: '.4', cursor: 'default' },
      '.rove-markdown-table-menu hr': { width: '100%', border: '0', borderTop: '1px solid var(--dsw-alias-border-l1)' },
      '.rove-markdown-column-width': { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '6px 8px' },
      '.rove-markdown-column-width input': { width: '52px', minWidth: '0', color: 'inherit', background: 'transparent', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '3px', padding: '4px', font: 'inherit' },
      '.rove-markdown-table .rove-markdown-column-resize': { position: 'absolute', right: '-4px', top: '0', height: '100%', width: '8px', minHeight: '28px', padding: '0', zIndex: '2', cursor: 'col-resize', touchAction: 'none' },
      '.rove-markdown-column-resize[hidden]': { display: 'none' },
      '.rove-markdown-column-resize:focus-visible': { outline: 'none' },
      '.rove-markdown-column-resize::after': { content: '""', position: 'absolute', inset: '2px 3px', background: 'transparent' },
      '.rove-markdown-column-resize:hover::after, .rove-markdown-column-resize:focus-visible::after, .rove-markdown-column-resize[data-resizing]::after': { background: 'var(--dsw-alias-brand-primary)' },
      '.rove-markdown-table-scroll': { overflowX: 'auto', maxWidth: '100%' },
      '.rove-markdown-table table': { borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed', minWidth: 'calc(var(--rove-markdown-table-columns, 2) * var(--rove-markdown-table-cell-min, 120px))' },
      '.rove-markdown-table td, .rove-markdown-table th': { border: '1px solid var(--dsw-alias-border-l1)', padding: '0', minWidth: 'var(--rove-markdown-table-cell-min, 120px)', verticalAlign: 'top', position: 'relative', fontWeight: 'normal' },
      '.rove-markdown-table th': { background: 'color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent)', fontWeight: '600' },
      '.rove-markdown-cell-preview': { display: 'block', boxSizing: 'border-box', textAlign: 'inherit', width: '100%', minHeight: '36px', padding: '8px 10px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', cursor: 'text' },
      '.rove-markdown-cell-preview:has(.rove-markdown-media)': { whiteSpace: 'normal' },
      '.rove-markdown-cell-preview code': { whiteSpace: 'pre-wrap' },
      '.rove-markdown-cell-link': { color: 'var(--dsw-alias-brand-primary)', textDecoration: 'underline', textUnderlineOffset: '3px', cursor: 'pointer' },
      '.rove-markdown-cell-link:focus-visible': { outline: '1px solid currentColor', outlineOffset: '2px' },
      '.rove-markdown-cell-link:has(.rove-markdown-media)': { display: 'block', textDecoration: 'none' },
      '.rove-markdown-cell-preview .rove-markdown-media': { display: 'flex', width: '100% !important', whiteSpace: 'normal', paddingBlock: '4px' },
      '.rove-markdown-cell-preview .rove-markdown-image img': { maxHeight: '240px' },
      '.rove-markdown-cell-preview .rove-markdown-media button': { font: '11px system-ui', padding: '2px 0' },
      '.rove-markdown-table textarea': { display: 'none', width: '100%', minHeight: '36px', boxSizing: 'border-box', border: '0', borderRadius: '0', outline: '0', resize: 'none', font: 'inherit', lineHeight: 'inherit', textAlign: 'inherit', background: 'transparent', color: 'inherit', padding: '8px 10px' },
      '.rove-markdown-table [data-editing]': { boxShadow: 'inset 0 -1px 0 var(--dsw-alias-brand-primary)' },
      '.rove-markdown-table [data-editing] > .rove-markdown-cell-preview': { display: 'none' },
      '.rove-markdown-table [data-editing] > textarea': { display: 'block' },
      '.rove-markdown-table [role=status], .rove-markdown-table-source': { font: '12px/1.5 system-ui', color: 'var(--dsw-alias-label-secondary)' },
    })] }
}
