import type { StateEffect } from '@codemirror/state'
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { captureSourceViewport } from './source-viewport.js'

// Retain an explicit navigation through deferred parsing and media measurement.
// User input cancels the old target; a completed scroll establishes a new anchor.
// Only the original CodeMirror scroll effect moves the view.
const navigation = ViewPlugin.fromClass(class {
  private target?: StateEffect<unknown>
  private frame = 0
  private top: number
  private left: number
  private width: number
  private height: number
  private contentHeight: number
  private parents: Node[]
  private readonly observer: MutationObserver
  private relocated = false
  constructor(readonly view: EditorView) {
    this.top = view.scrollDOM.scrollTop; this.left = view.scrollDOM.scrollLeft
    this.width = view.scrollDOM.clientWidth; this.height = view.scrollDOM.clientHeight
    this.contentHeight = view.scrollDOM.scrollHeight
    this.parents = this.ancestors()
    this.observer = new MutationObserver(records => {
      if (!records.some(record => [...record.removedNodes].some(node => node === view.dom || this.parents.includes(node)))) return
      this.relocated = true; this.observeParents(); this.restore()
    })
    this.observeParents()
    // CodeMirror measures synchronously in its scroll handler. Observe the
    // user's movement before that measurement updates the retained coordinates.
    view.scrollDOM.addEventListener('scroll', this.scrolled, { passive: true, capture: true })
    for (const name of ['wheel', 'touchmove', 'pointerdown', 'keydown']) view.scrollDOM.addEventListener(name, this.cancel, { passive: true, capture: true })
  }
  private cancel = () => { this.target = undefined; cancelAnimationFrame(this.frame); this.frame = 0 }
  private ancestors() {
    const parents: Node[] = []
    for (let parent = this.view.dom.parentNode; parent; parent = parent.parentNode) parents.push(parent)
    return parents
  }
  private moved(parents = this.ancestors()) { return parents.length !== this.parents.length || parents.some((parent, index) => parent !== this.parents[index]) }
  private observeParents() {
    this.observer.disconnect()
    // Observe only the owning ancestry's direct children, never document text.
    // Removal and reinsertion into the same parent otherwise looks unchanged
    // by the time the browser delivers its delayed scroll event.
    for (const parent of this.ancestors()) this.observer.observe(parent, { childList: true })
  }
  private restore() {
    if (!this.target || this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      if (this.target) this.view.dispatch({ effects: this.target })
    })
  }
  private scrolled = () => {
    // Moving the existing pane can reset scrollTop without changing its size.
    // That is a layout transition, not a new reading position. Observe the
    // original DOM ancestry before CodeMirror's synchronous scroll measurement.
    if (this.relocated || this.moved()) { this.restore(); return }
    // Browser anchoring also scrolls when measured content or the pane resizes.
    // Let the existing navigation settle through that geometry change; explicit
    // wheel/touch/key/pointer input still cancels immediately below.
    const resized = this.width !== this.view.scrollDOM.clientWidth || this.height !== this.view.scrollDOM.clientHeight || this.contentHeight !== this.view.scrollDOM.scrollHeight
    // Both user movement and delayed browser anchoring can emit a scroll at
    // unchanged dimensions. Adopt its current source anchor instead of erasing
    // navigation: moving the pane's DOM can otherwise reset scrollTop to zero.
    if (!resized && (Math.abs(this.view.scrollDOM.scrollTop - this.top) > 1 || Math.abs(this.view.scrollDOM.scrollLeft - this.left) > 1)) {
      // A line-start snapshot can retain an offset larger than that line after
      // wrapping changes, pushing the passage entirely above the viewport.
      // Keep the actual visible source position through the existing owner.
      this.retain(captureSourceViewport(this.view)?.effect ?? this.view.scrollSnapshot())
    }
  }
  retain(target: StateEffect<unknown>) { this.target = target }
  measured(update: ViewUpdate) {
    const parents = this.ancestors(), moved = this.relocated || this.moved(parents); this.parents = parents; this.relocated = false
    if (moved) this.observeParents()
    this.top = this.view.scrollDOM.scrollTop; this.left = this.view.scrollDOM.scrollLeft
    this.width = this.view.scrollDOM.clientWidth; this.height = this.view.scrollDOM.clientHeight
    this.contentHeight = this.view.scrollDOM.scrollHeight
    if (update.docChanged || update.selectionSet) this.cancel()
    const requested = update.transactions.some(transaction => transaction.scrollIntoView)
    const start = requested && update.state.selection.main.empty && update.state.selection.main.head === 0
    // A hidden BOM or Markdown marker can have caret coordinates below a large
    // first heading. At document start, use the available viewport as a leading
    // margin so the original scroll owner reveals the complete first line.
    if (requested) this.retain(EditorView.scrollIntoView(update.state.selection.main, start ? { y: 'start', yMargin: this.view.scrollDOM.clientHeight } : {}))
    if (update.geometryChanged || start || moved) this.restore()
  }
  destroy() {
    this.cancel(); this.observer.disconnect(); this.view.scrollDOM.removeEventListener('scroll', this.scrolled, true)
    for (const name of ['wheel', 'touchmove', 'pointerdown', 'keydown']) this.view.scrollDOM.removeEventListener(name, this.cancel, true)
  }
})

export const sourceScroll = [navigation, EditorView.updateListener.of(update => update.view.plugin(navigation)?.measured(update))]
export function retainSourceScroll(view: EditorView, target: StateEffect<unknown>) { view.plugin(navigation)?.retain(target) }
