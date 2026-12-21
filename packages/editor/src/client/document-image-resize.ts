import { closeHistory } from 'prosemirror-history'
import type { DocumentEditor } from './document-blocks.js'
import { inlineImageTarget, type NativeImageDetails, type NativeImageTarget } from './document-image-target.js'

const bounded = (value: number) => Math.max(1, Math.min(8000, Math.round(value)))

export function resizedNativeImage(value: NativeImageDetails, width: number, initialWidth: number): NativeImageDetails {
  if (!Number.isFinite(width) || !Number.isFinite(initialWidth) || initialWidth <= 0) throw new Error('Invalid image dimensions.')
  width = bounded(width)
  return { ...value, width, height: value.height ? bounded(width * value.height / initialWidth) : undefined }
}

/** One gesture stays in the original native history and retains the captured
 * occurrence guard. The transient preview never changes document state. */
export function commitNativeImageResize(editor: DocumentEditor, target: NativeImageTarget, width: number, initialWidth: number) {
  if (!editor.isEditable || !target.matches()) return false
  const value = resizedNativeImage(target.initial, width, initialWidth)
  if (value.width === target.initial.width && value.height === target.initial.height) return false
  editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
  target.update(value)
  editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
  return true
}

export function documentImageResize(editor: DocumentEditor, box: HTMLElement, picture: HTMLImageElement,
  handle: HTMLButtonElement, getPos: () => number | undefined, failed: () => void) {
  let disposed = false
  let active: { target: NativeImageTarget; state: DocumentEditor['prosemirrorState']; pointer: number;
    x: number; initial: number; width: number; boxWidth: string; imageWidth: string; imageHeight: string } | undefined
  const size = () => bounded(picture.getBoundingClientRect().width || picture.naturalWidth || 1)
  const present = () => {
    if (disposed) return
    try { handle.setAttribute('aria-valuenow', String(active?.width ?? inlineImageTarget(editor, getPos).initial.width ?? size())) }
    catch { /* The original node may have been removed during an update. */ }
  }
  const current = (saved: NonNullable<typeof active>) => !disposed && box.isConnected && editor.isEditable
    && editor.prosemirrorState.doc === saved.state.doc && editor.prosemirrorState.selection.eq(saved.state.selection) && saved.target.matches()
  const finish = (commit: boolean) => {
    const saved = active; active = undefined
    if (!saved) return
    document.removeEventListener('keydown', escape, true); window.removeEventListener('blur', cancel)
    box.style.width = saved.boxWidth; picture.style.width = saved.imageWidth; picture.style.height = saved.imageHeight
    if (handle.hasPointerCapture(saved.pointer)) handle.releasePointerCapture(saved.pointer)
    if (commit && current(saved) && saved.width !== saved.initial) {
      try { commitNativeImageResize(editor, saved.target, saved.width, saved.initial) } catch { failed() }
    }
    present()
  }
  const cancel = () => finish(false)
  const escape = (event: KeyboardEvent) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); cancel() }
  }
  handle.onpointerdown = event => {
    if (event.button !== 0 || active || disposed || !editor.isEditable || !picture.naturalWidth) return
    event.preventDefault(); event.stopPropagation()
    try {
      const target = inlineImageTarget(editor, getPos), initial = size()
      handle.focus({ preventScroll: true })
      active = { target, state: editor.prosemirrorState, pointer: event.pointerId, x: event.clientX, initial, width: initial,
        boxWidth: box.style.width, imageWidth: picture.style.width, imageHeight: picture.style.height }
      handle.setPointerCapture(event.pointerId)
      document.addEventListener('keydown', escape, true); window.addEventListener('blur', cancel)
    } catch { cancel(); failed() }
  }
  handle.onpointermove = event => {
    if (!active || event.pointerId !== active.pointer) return
    if (!current(active)) { cancel(); return }
    active.width = bounded(active.initial + event.clientX - active.x)
    const value = resizedNativeImage(active.target.initial, active.width, active.initial)
    box.style.width = value.width + 'px'; picture.style.width = value.width + 'px'; picture.style.height = value.height ? value.height + 'px' : 'auto'
    present()
  }
  handle.onpointerup = event => { if (event.pointerId === active?.pointer) { event.preventDefault(); event.stopPropagation(); finish(true) } }
  handle.onpointercancel = handle.onlostpointercapture = cancel
  handle.onclick = event => { event.preventDefault(); event.stopPropagation() }
  handle.onkeydown = event => {
    const step = event.shiftKey ? 1 : 10
    const delta = ['ArrowLeft', 'ArrowDown'].includes(event.key) ? -step : ['ArrowRight', 'ArrowUp'].includes(event.key) ? step : undefined
    if (delta === undefined || event.ctrlKey || event.metaKey || event.altKey || disposed || !editor.isEditable || !picture.naturalWidth) return
    event.preventDefault(); event.stopPropagation()
    if (active) return
    try {
      const target = inlineImageTarget(editor, getPos), initial = target.initial.width ?? size()
      commitNativeImageResize(editor, target, initial + delta, initial); present()
    } catch { failed() }
  }
  picture.addEventListener('load', present); present()
  return () => {
    disposed = true; cancel(); picture.removeEventListener('load', present)
    handle.onpointerdown = handle.onpointermove = handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = handle.onclick = handle.onkeydown = null
  }
}
