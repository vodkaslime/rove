import { WidgetType, type EditorView } from '@codemirror/view'
import type { MarkdownReference } from '../shared/markdown-links.js'

export interface MarkdownReferenceMount {
  element: HTMLElement; path: string; reference: MarkdownReference;
  edit(): void; open(): void; change?(): void;
}
export type MarkdownReferenceRenderer = (mount: MarkdownReferenceMount) => () => void
const mounts = new WeakMap<HTMLElement, () => void>()

/** The original source view owns the DOM and its portal lifetime. Source text is
 * never rewritten to create a preview, and detached widgets cannot move a caret.
 */
export class MarkdownReferenceWidget extends WidgetType {
  constructor(readonly path: string, readonly reference: MarkdownReference, readonly render: MarkdownReferenceRenderer, readonly follow: (position: number, view: EditorView) => void, readonly change?: (view: EditorView, position: number) => void, readonly writable = true) { super() }
  eq(other: MarkdownReferenceWidget) { return this.writable === other.writable && !!this.change === !!other.change && this.path === other.path && this.render === other.render && JSON.stringify(this.reference) === JSON.stringify(other.reference) }
  toDOM(view: EditorView) {
    const element = document.createElement('span'); element.className = 'rove-markdown-reference'; element.contentEditable = 'false'
    element.dataset.markdownReference = this.reference.href
    let live = true
    const position = () => { if (!live || !element.isConnected) return; const at = view.posAtDOM(element); return view.state.doc.sliceString(at, at + this.reference.sourceText.length) === this.reference.sourceText ? at : undefined }
    const stop = this.render({ element, path: this.path, reference: this.reference,
      edit: () => { const at = position(); if (at !== undefined) { view.dispatch({ selection: { anchor: at }, scrollIntoView: true }); view.focus() } },
      open: () => { const at = position(); if (at !== undefined) this.follow(at, view) },
      ...(!view.state.readOnly && this.change ? { change: () => { const at = position(); if (at !== undefined && !view.state.readOnly) this.change?.(view, at) } } : {}),
    })
    const observer = new ResizeObserver(() => { if (live && element.isConnected) view.requestMeasure() })
    observer.observe(element)
    // CodeMirror may retain DOM while replacing an equal WidgetType instance.
    // Cleanup follows that DOM, not the retired instance that created it.
    mounts.set(element, () => { live = false; observer.disconnect(); stop() })
    return element
  }
  destroy(element: HTMLElement) { mounts.get(element)?.(); mounts.delete(element) }
  ignoreEvent() { return true }
}
