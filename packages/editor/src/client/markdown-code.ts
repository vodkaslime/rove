import { markdownOptions, type MarkdownOptions } from './markdown-configuration.js'
import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state'
import { syntaxTree } from '@codemirror/language'
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { markdownFrontmatterEnd } from './markdown-media-index.js'
import { technicalTypes } from '../shared/document-technical.js'
import type { MessageKey } from '@rove/runtime/i18n'

export const codeMessages = ['Code block', 'Copy code', 'Edit code source', 'Copy failed. Select the code and copy it manually.', 'Copied', 'Plain text'] as const satisfies readonly MessageKey[]

export interface MarkdownCodeBlock {
  from: number; to: number; openTo: number; closeFrom?: number;
  language: string; code: string; raw: string;
}
const cache = new WeakMap<EditorState['doc'], { tree: ReturnType<typeof syntaxTree>; blocks: MarkdownCodeBlock[] }>()

/** The original parser owns container stripping, delimiters and literal code.
 * Presentation never serializes the document or interprets code as Markdown. */
export function markdownCodeBlocks(state: EditorState): MarkdownCodeBlock[] {
  const tree = syntaxTree(state), previous = cache.get(state.doc)
  if (previous?.tree === tree) return previous.blocks
  const blocks: MarkdownCodeBlock[] = [], metadata = markdownFrontmatterEnd(state.doc)
  tree.iterate({ enter(node) {
    if (node.to <= metadata || ['CodeBlock', 'HTMLBlock', 'InlineCode'].includes(node.name)) return false
    if (node.name !== 'FencedCode') return
    if (node.from < metadata) return false
    const marks = node.node.getChildren('CodeMark'), opening = marks[0], closing = marks[1], info = node.node.getChild('CodeInfo')
    if (!opening) return false
    blocks.push({ from: node.from, to: node.to, openTo: state.doc.lineAt(opening.to).to,
      ...(closing ? { closeFrom: state.doc.lineAt(closing.from).from } : {}),
      language: info ? state.doc.sliceString(info.from, info.to).trim().split(/\s+/)[0]! : '',
      code: node.node.getChildren('CodeText').map(part => state.doc.sliceString(part.from, part.to)).join(''),
      raw: state.doc.sliceString(node.from, node.to) })
    return false
  } })
  cache.set(state.doc, { tree, blocks }); return blocks
}

interface Options {
  text(key: MessageKey): string;
  covered(state: EditorState, from: number, to: number): boolean;
}
interface Presentation { blocks: MarkdownCodeBlock[]; decorations: DecorationSet }

export function markdownCodePresentation(configuration: MarkdownOptions<Options>): Extension {
  const refresh = StateEffect.define<null>()
  const mounts = new WeakMap<HTMLElement, (next: CodeHeader) => boolean>()
  class CodeHeader extends WidgetType {
    constructor(readonly block: MarkdownCodeBlock, readonly reading: boolean, readonly options: Options) { super() }
    eq(other: CodeHeader) { return this.block.raw === other.block.raw && this.reading === other.reading && this.options === other.options }
    toDOM(view: EditorView) {
      let options = this.options
      let statusKey: MessageKey | undefined
      const header = document.createElement('span'), language = document.createElement('span'), copy = document.createElement('button'), status = document.createElement('span')
      header.className = 'rove-markdown-code-header'; header.contentEditable = 'false'; header.setAttribute('role', 'group'); header.setAttribute('aria-label', options.text('Code block'))
      language.textContent = this.block.language || options.text('Plain text'); language.className = 'rove-markdown-code-language'
      copy.type = 'button'; copy.textContent = options.text('Copy code'); status.setAttribute('role', 'status')
      const current = () => {
        if (!header.isConnected) return
        const position = view.posAtDOM(header), block = view.state.field(field, false)?.blocks.find(block => block.from === position)
        return block?.raw === this.block.raw ? block : undefined
      }
      copy.onclick = async () => {
        const block = current()
        if (!block) return
        try { await navigator.clipboard.writeText(block.code); if (current()) { statusKey = 'Copied'; status.textContent = options.text(statusKey) } }
        catch { if (current()) { statusKey = 'Copy failed. Select the code and copy it manually.'; status.textContent = options.text(statusKey) } }
      }
      header.append(language, copy)
      let edit: HTMLButtonElement | undefined
      if (!this.reading) {
        edit = document.createElement('button'); edit.type = 'button'; edit.textContent = options.text('Edit code source')
        edit.onclick = () => {
          const block = current()
          if (!block || view.state.readOnly) return
          view.dispatch({ selection: { anchor: block.from }, scrollIntoView: true }); view.focus()
        }
        header.append(edit)
      }
      header.append(status)
      mounts.set(header, next => {
        if (next.block.raw !== this.block.raw || next.reading !== this.reading) return false
        options = next.options
        header.setAttribute('aria-label', options.text('Code block'))
        language.textContent = next.block.language || options.text('Plain text'); copy.textContent = options.text('Copy code')
        if (edit) edit.textContent = options.text('Edit code source')
        if (statusKey) status.textContent = options.text(statusKey)
        return true
      })
      return header
    }
    updateDOM(element: HTMLElement) { return mounts.get(element)?.(this) ?? false }
    destroy(element: HTMLElement) { mounts.delete(element) }
    ignoreEvent() { return true }
  }
  const decorate = (state: EditorState, blocks: MarkdownCodeBlock[]) => Decoration.set(blocks.flatMap(block => {
    // The original technical renderer also owns pending and failed previews.
    // Its async range list may be empty while it is preserving visible source.
    if (technicalTypes.some(kind => kind === block.language) || markdownOptions(configuration, state).covered(state, block.from, block.to)) return []
    if (!state.readOnly && state.selection.ranges.some(range =>
      range.from <= block.openTo && range.to >= state.doc.lineAt(block.from).from ||
      block.closeFrom !== undefined && range.from <= block.to && range.to >= block.closeFrom)) return []
    const ranges = [Decoration.replace({ widget: new CodeHeader(block, state.readOnly, markdownOptions(configuration, state)), inclusive: false }).range(block.from, block.openTo)]
    if (block.closeFrom !== undefined) ranges.push(Decoration.replace({ block: true, inclusiveEnd: false }).range(block.closeFrom, Math.min(state.doc.length, state.doc.lineAt(block.to).to + 1)))
    return ranges
  }), true)
  const field = StateField.define<Presentation>({
    create(state) { const blocks = markdownCodeBlocks(state); return { blocks, decorations: decorate(state, blocks) } },
    update(value, transaction) {
      const blocks = transaction.docChanged || transaction.effects.some(effect => effect.is(refresh)) || syntaxTree(transaction.state) !== syntaxTree(transaction.startState) ? markdownCodeBlocks(transaction.state) : value.blocks
      return { blocks, decorations: decorate(transaction.state, blocks) }
    },
    provide: field => EditorView.decorations.from(field, value => value.decorations),
  })
  const lifecycle = ViewPlugin.fromClass(class {
    private timer?: ReturnType<typeof setTimeout>
    constructor(private readonly view: EditorView) {}
    update(update: ViewUpdate) {
      if (syntaxTree(update.state) === syntaxTree(update.startState)) return
      clearTimeout(this.timer); this.timer = setTimeout(() => { this.timer = undefined; this.view.dispatch({ effects: refresh.of(null) }) }, 0)
    }
    destroy() { clearTimeout(this.timer) }
  })
  return [field, lifecycle, EditorView.theme({
    '.rove-markdown-code-header': { display: 'inline-flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '4px 14px', width: '100%', maxWidth: '100%', paddingBlock: '7px', color: 'var(--dsw-alias-label-secondary)', font: '12px/1.5 system-ui', verticalAlign: 'baseline' },
    '.rove-markdown-code-language': { marginRight: 'auto', overflowWrap: 'anywhere', minWidth: '0' },
    '.rove-markdown-code-header button': { font: 'inherit', background: 'transparent', border: '0', color: 'inherit', padding: '0', cursor: 'pointer' },
    '.rove-markdown-code-header button:hover, .rove-markdown-code-header button:focus-visible': { color: 'var(--dsw-alias-label-primary)', textDecoration: 'underline', outline: 'none' },
    '.rove-markdown-code-header [role=status]:empty': { display: 'none' },
  })]
}
