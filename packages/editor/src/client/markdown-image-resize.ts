import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import type { MarkdownMediaResource } from '../shared/markdown-resources.js'

/** Transient geometry belongs to the mounted media widget. Source/history only
 * receive the final width, and Escape/disposal never commits a partial drag. */
export function markdownImageResize(view: EditorView, box: HTMLElement, picture: HTMLImageElement, handle: HTMLButtonElement,
  resource: () => MarkdownMediaResource, apply: (resource: MarkdownMediaResource, width: number, state: EditorState) => void) {
  let active: { state: EditorState; resource: MarkdownMediaResource; pointer: number; x: number; initial: number; width: number; box: string; image: string; height: string } | undefined
  let disposed = false
  const size = () => Math.max(1, Math.min(4096, Math.round(picture.getBoundingClientRect().width || resource().width || picture.naturalWidth || 1)))
  const present = () => handle.setAttribute('aria-valuenow', String(active?.width ?? resource().width ?? size()))
  const finish = (commit: boolean) => {
    const saved = active; active = undefined
    if (!saved) return
    document.removeEventListener('keydown', escape, true)
    box.style.width = saved.box; picture.style.width = saved.image; picture.style.height = saved.height
    if (handle.hasPointerCapture(saved.pointer)) handle.releasePointerCapture(saved.pointer)
    present(); view.requestMeasure()
    if (commit && !disposed && box.isConnected && !view.state.readOnly && view.state.doc === saved.state.doc && view.state.selection.eq(saved.state.selection) && saved.width !== saved.initial)
      apply(saved.resource, saved.width, saved.state)
  }
  const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); finish(false) } }
  handle.onpointerdown = event => {
    if (event.button !== 0 || view.state.readOnly || disposed || !picture.naturalWidth) return
    event.preventDefault(); event.stopPropagation()
    const initial = size()
    active = { state: view.state, resource: resource(), pointer: event.pointerId, x: event.clientX, initial, width: initial,
      box: box.style.width, image: picture.style.width, height: picture.style.height }
    handle.setPointerCapture(event.pointerId); document.addEventListener('keydown', escape, true)
  }
  handle.onpointermove = event => {
    if (!active || event.pointerId !== active.pointer) return
    if (view.state.readOnly || view.state.doc !== active.state.doc || !view.state.selection.eq(active.state.selection)) { finish(false); return }
    const width = Math.max(1, Math.min(4096, Math.round(active.initial + event.clientX - active.x)))
    active.width = width; box.style.width = width + 'px'; picture.style.width = width + 'px'
    if (active.resource.width && active.resource.height) picture.style.height = Math.max(1, Math.min(4096, Math.round(width * active.resource.height / active.resource.width))) + 'px'
    present(); view.requestMeasure()
  }
  handle.onpointerup = event => { if (event.pointerId === active?.pointer) { event.preventDefault(); event.stopPropagation(); finish(true) } }
  handle.onpointercancel = handle.onlostpointercapture = () => finish(false)
  handle.onclick = event => { event.preventDefault(); event.stopPropagation() }
  handle.onkeydown = event => {
    const step = event.shiftKey ? 1 : 10, current = resource().width ?? size()
    const width = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? current - step : event.key === 'ArrowRight' || event.key === 'ArrowUp' ? current + step : undefined
    if (width === undefined || event.ctrlKey || event.metaKey || event.altKey || view.state.readOnly || disposed) return
    event.preventDefault(); event.stopPropagation()
    apply(resource(), Math.max(1, Math.min(4096, width)), view.state)
  }
  return { present, dispose() { disposed = true; finish(false) } }
}
