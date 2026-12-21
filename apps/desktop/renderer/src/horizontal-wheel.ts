/**
 * Move a horizontally overflowing strip from a wheel gesture.
 *
 * Trackpads usually provide `deltaX`, while a regular mouse wheel provides
 * `deltaY`.  Prefer whichever axis carries the larger gesture so both kinds
 * of input feel the same.  The return value tells callers whether the strip
 * actually moved; callers can then leave the browser's default scrolling
 * intact when the strip is already at an edge.
 */
export function scrollHorizontal(element: HTMLElement, deltaX: number, deltaY: number, deltaMode = 0): boolean {
  if (element.scrollWidth <= element.clientWidth) return false
  const delta = Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : deltaY
  if (!delta) return false
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? element.clientWidth : 1
  const before = element.scrollLeft
  element.scrollBy({ left: delta * unit, behavior: 'auto' })
  return element.scrollLeft !== before
}

