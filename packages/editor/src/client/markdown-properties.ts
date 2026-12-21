import { markdownOptions, type MarkdownOptions } from './markdown-configuration.js'
import { StateField, type EditorState } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view'
import { markdownFrontmatterEnd } from './markdown-media-index.js'
import type { MessageKey } from '@rove/runtime/i18n'

/** The owning view handles navigation, including activation of an inactive pane. */
export const openMarkdownPropertiesEvent = 'rove-editor-open-properties'

export function markdownPropertyPresentation(configuration: MarkdownOptions<{ text(key: MessageKey): string }>) {
  class Properties extends WidgetType {
    constructor(readonly label: string) { super() }
    eq(other: Properties) { return this.label === other.label }
    toDOM(view: EditorView) {
      const element = document.createElement('div'), button = document.createElement('button')
      element.className = 'rove-markdown-properties'; element.contentEditable = 'false'
      button.type = 'button'; button.textContent = this.label
      button.setAttribute('aria-label', this.label)
      button.onclick = () => {
        if (element.isConnected && !view.state.readOnly && markdownFrontmatterEnd(view.state.doc))
          view.dom.dispatchEvent(new Event(openMarkdownPropertiesEvent))
      }
      element.append(button); return element
    }
    updateDOM(element: HTMLElement) {
      const button = element.querySelector('button')!
      button.textContent = this.label; button.setAttribute('aria-label', this.label); return true
    }
    ignoreEvent() { return true }
  }
  const decorate = (state: EditorState) => {
    const end = markdownFrontmatterEnd(state.doc)
    if (!end || !state.readOnly && state.selection.ranges.some(range => range.from < end)) return Decoration.none
    // Without a terminating newline the end caret still belongs to the closing
    // delimiter. Keep that line visible until the user starts a real body line.
    if (!state.readOnly && end === state.doc.length && state.doc.lineAt(end).from < end) return Decoration.none
    // Keep the final newline outside the replacement. Consuming it merges the
    // properties widget and first body line in CodeMirror's height map, which
    // undercounts a styled heading and misroutes pointer/hover coordinates.
    const to = state.doc.sliceString(end - 1, end) === '\n' ? end - 1 : end
    return Decoration.set([Decoration.replace({ block: true, inclusiveEnd: false,
      ...(state.readOnly ? {} : { widget: new Properties(markdownOptions(configuration, state).text('Document properties')) }),
    }).range(0, to)])
  }
  const field: StateField<DecorationSet> = StateField.define<DecorationSet>({
    create: decorate,
    update: (value, transaction) => !transaction.startState.field(field, false) || markdownOptions(configuration, transaction.state) !== markdownOptions(configuration, transaction.startState) || transaction.docChanged || transaction.selection || transaction.startState.readOnly !== transaction.state.readOnly ? decorate(transaction.state) : value,
    provide: field => EditorView.decorations.from(field),
  })
  return [field, EditorView.theme({
    '.rove-markdown-properties': { paddingBlockEnd: '8px', maxWidth: '100%' },
    '.rove-markdown-properties button': { border: '0', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', font: '12px system-ui', padding: '4px 0', cursor: 'pointer', maxWidth: '100%', whiteSpace: 'normal', textAlign: 'start' },
    '.rove-markdown-properties button::before': { content: '"›"', marginInlineEnd: '7px' },
    '.rove-markdown-properties button:hover, .rove-markdown-properties button:focus-visible': { color: 'var(--dsw-alias-label-primary)', textDecoration: 'underline', outline: 'none' },
  })]
}
