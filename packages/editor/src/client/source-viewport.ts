import { StateEffect, StateField, type ChangeDesc } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

/** A source anchor, independent of the caret and the current font/line wrapping. */
export interface SourceReadingPosition { position: number; yMargin: number; xMargin: number }
export interface SourceViewport { effect: StateEffect<unknown>; saved?: SourceReadingPosition }

// Optional presentation metadata must never make a recoverable text draft fail.
export function readingPosition(value: unknown, length: number): SourceReadingPosition | undefined {
  if (!value || typeof value !== 'object') return
  const { position, yMargin, xMargin } = value as SourceReadingPosition
  if (!Number.isSafeInteger(position) || position < 0 || !Number.isFinite(yMargin) || !Number.isFinite(xMargin)
    || Math.abs(yMargin) > 1e6 || Math.abs(xMargin) > 1e6) return
  return { position: Math.min(position, length), yMargin, xMargin }
}
export function restoredViewport(saved: SourceReadingPosition): SourceViewport {
  return { saved, effect: EditorView.scrollIntoView(saved.position, { y: 'start', x: 'start', yMargin: saved.yMargin, xMargin: saved.xMargin }) }
}
export function mapSourceViewport(value: SourceViewport, changes: ChangeDesc): SourceViewport {
  return { effect: value.effect.map(changes)!, saved: value.saved && { ...value.saved, position: changes.mapPos(value.saved.position, 1) } }
}
export const keepSourceViewport = StateEffect.define<SourceViewport>()
export const sourceViewport = StateField.define<SourceViewport | undefined>({
  create: () => undefined,
  update(value, transaction) {
    if (value && transaction.docChanged) value = mapSourceViewport(value, transaction.changes)
    for (const effect of transaction.effects) if (effect.is(keepSourceViewport)) value = effect.value
    return value
  },
})
export function captureSourceViewport(view: EditorView): SourceViewport | undefined {
  const bounds = view.scrollDOM.getBoundingClientRect(), content = view.contentDOM.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return
  // A long wrapped line can start far above the screen. Store the actual visible
  // text position, using public coordinate APIs rather than private effect data.
  // Sample the visible leading edge. Half a line can already be in the next
  // passage when the current glyph row is clipped at the top of the pane.
  const position = view.posAtCoords({ x: Math.max(content.left, bounds.left) + 1, y: bounds.top + Math.min(1, bounds.height / 2) })
  const coords = position === null ? null : view.coordsAtPos(position)
  return coords ? restoredViewport({ position: position!, yMargin: coords.top - bounds.top, xMargin: coords.left - bounds.left })
    : { effect: view.scrollSnapshot(), saved: view.state.field(sourceViewport)?.saved }
}
