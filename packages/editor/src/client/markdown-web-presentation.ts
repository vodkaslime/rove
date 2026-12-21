import { markdownContainer, presentMarkdownContainer, sameMarkdownContainer, type MarkdownContainer } from './markdown-containers.js'
import { StateField, type EditorState, type Text } from '@codemirror/state'
import { syntaxTree } from '@codemirror/language'
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view'
import { markdownWebCards, type MarkdownWebCard } from '../shared/markdown-web.js'

export interface MarkdownWebMount {
  element: HTMLElement; card: MarkdownWebCard; reading: boolean;
  edit(): void; source(): void;
}
export type MarkdownWebRenderer = (mount: MarkdownWebMount) => () => void
const parsed = new WeakMap<Text, MarkdownWebCard[]>()
export function markdownWebEntries(state: EditorState) {
  let cards = parsed.get(state.doc)
  if (!cards) { cards = markdownWebCards(state.doc.toString()); parsed.set(state.doc, cards) }
  return cards
}
export function markdownWebPresentation(render: MarkdownWebRenderer, edit: (view: EditorView, at: number) => void) {
  const mounts = new WeakMap<HTMLElement, () => void>()
  class Card extends WidgetType {
    constructor(readonly card: MarkdownWebCard, readonly reading: boolean, readonly container?: MarkdownContainer) { super() }
    eq(other: Card) { return this.reading === other.reading && this.card.source === other.card.source && sameMarkdownContainer(this.container, other.container) }
    toDOM(view: EditorView) {
      const element = document.createElement('div'); element.className = 'rove-markdown-web'; element.contentEditable = 'false'
      // CodeMirror measures the widget's border box. Contain the card's own
      // margins so later lines and pointer coordinates include that spacing.
      element.style.display = 'flow-root'
      presentMarkdownContainer(element, this.container)
      let live = true
      const at = () => {
        if (!live || !element.isConnected) return
        const position = view.posAtDOM(element) + (this.container ? this.container.to - this.container.from : 0)
        return view.state.doc.sliceString(position, position + this.card.source.length) === this.card.source ? position : undefined
      }
      const stop = render({ element, card: this.card, reading: this.reading,
        edit: () => { const position = at(); if (position !== undefined && !view.state.readOnly) edit(view, position) },
        source: () => { const position = at(); if (position !== undefined) { view.dispatch({ selection: { anchor: position }, scrollIntoView: true }); view.focus() } },
      })
      const observer = new ResizeObserver(() => { if (live && element.isConnected) view.requestMeasure() }); observer.observe(element)
      mounts.set(element, () => { live = false; observer.disconnect(); stop() })
      return element
    }
    destroy(element: HTMLElement) { mounts.get(element)?.(); mounts.delete(element) }
    ignoreEvent() { return true }
  }
  const decorate = (state: EditorState) => {
    const source = state.doc.toString()
    return Decoration.set(markdownWebEntries(state).flatMap(card => {
      const container = markdownContainer(state, card.from, source), from = container?.from ?? card.from
      if (!state.readOnly && state.selection.ranges.some(range => range.from < card.to && range.to >= from)) return []
      return [Decoration.replace({ block: true, inclusive: false, widget: new Card(card, state.readOnly, container) }).range(from, card.to)]
    }), true)
  }
  return StateField.define<DecorationSet>({ create: decorate,
    update: (value, tr) => tr.docChanged || tr.selection || tr.startState.readOnly !== tr.state.readOnly || syntaxTree(tr.state) !== syntaxTree(tr.startState) ? decorate(tr.state) : value,
    provide: field => EditorView.decorations.from(field),
  })
}
