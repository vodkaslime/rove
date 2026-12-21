import { StateField, type EditorState, type Text } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view'
import { readMarkdownComments, resolveMarkdownPassage, type MarkdownDiscussionData } from '../shared/markdown-comments.js'

export const openMarkdownCommentsEvent = 'rove-editor-open-comments'
const parsed = new WeakMap<Text, MarkdownDiscussionData>()
export function markdownDiscussionData(state: EditorState) {
  let value = parsed.get(state.doc)
  if (!value) { value = readMarkdownComments(state.doc.toString()); parsed.set(state.doc, value) }
  return value
}
export function markdownCommentPresentation(label: string, compact: boolean) {
  class Discussions extends WidgetType {
    constructor(readonly count: number) { super() }
    eq(other: Discussions) { return this.count === other.count }
    toDOM(view: EditorView) {
      const element = document.createElement('div'), button = document.createElement('button')
      element.className = 'rove-markdown-discussions'; element.contentEditable = 'false'
      button.type = 'button'; button.textContent = label + ' · ' + this.count
      button.onclick = () => view.dom.dispatchEvent(new Event(openMarkdownCommentsEvent))
      element.append(button); return element
    }
    ignoreEvent() { return true }
  }
  const decorate = (state: EditorState): DecorationSet => {
    const data = markdownDiscussionData(state), ranges = []
    if (data.warning) return Decoration.none
    const text = state.doc.toString(), threads = Object.values(data.threads).filter(thread => !thread.deletedAt)
    for (const thread of threads) if (!thread.resolution?.resolved) {
      const target = resolveMarkdownPassage(text, thread.passage, data)
      if (target) ranges.push(Decoration.mark({ class: 'rove-markdown-commented', attributes: { 'data-markdown-thread': thread.id } }).range(target.from, target.to))
    }
    if (compact && data.region && (state.readOnly || !state.selection.ranges.some(range => range.to >= data.region!.from && range.from <= data.region!.to))) {
      ranges.push(Decoration.replace({ block: true, inclusive: false, widget: new Discussions(threads.length) }).range(data.region.from, data.region.to))
    }
    return Decoration.set(ranges, true)
  }
  const field = StateField.define<DecorationSet>({ create: decorate,
    update: (value, tr) => tr.docChanged || tr.selection || tr.startState.readOnly !== tr.state.readOnly ? decorate(tr.state) : value,
    provide: field => EditorView.decorations.from(field),
  })
  return [field, EditorView.theme({
    '.rove-markdown-commented': { textDecoration: 'underline', textDecorationStyle: 'dotted', textDecorationColor: 'var(--dsw-alias-label-secondary)', textUnderlineOffset: '4px' },
    '.rove-markdown-discussions': { paddingBlock: '8px' },
    '.rove-markdown-discussions button': { border: '0', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', font: '12px system-ui', padding: '4px 0', cursor: 'pointer' },
  })]
}
