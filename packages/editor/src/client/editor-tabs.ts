import { useLayoutEffect, type RefObject, type WheelEvent as ReactWheelEvent } from 'react'

/**
 * Scroll a tab strip with either a regular mouse wheel or a trackpad gesture.
 * Returning whether the strip moved lets the caller preserve normal browser
 * scrolling when the strip has reached one of its edges.
 */
export function scrollEditorTabs(element: HTMLElement, deltaX: number, deltaY: number, deltaMode = 0): boolean {
  if (element.scrollWidth <= element.clientWidth) return false
  const delta = Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : deltaY
  if (!delta) return false
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? element.clientWidth : 1
  const before = element.scrollLeft
  element.scrollBy({ left: delta * unit, behavior: 'auto' })
  return element.scrollLeft !== before
}

/** React wheel handler shared by source-editor and document tabs. */
export function onEditorTabsWheel(event: ReactWheelEvent<HTMLElement>): void {
  if (scrollEditorTabs(event.currentTarget, event.deltaX, event.deltaY, event.deltaMode)) event.preventDefault()
}

/** Reveal the complete active tab after navigation, renaming or pane resizing.
 * Scroll only this strip, without moving the enclosing workspace or document.
 */
export function useEditorTabReveal(reference: RefObject<HTMLDivElement | null>, identity: string) {
  useLayoutEffect(() => {
    const strip = reference.current, active = strip?.querySelector<HTMLElement>('[data-selected=true]')
    if (!strip || !active) return
    const reveal = () => {
      const viewport = strip.getBoundingClientRect(), tab = active.getBoundingClientRect()
      if (!viewport.width) return
      const delta = tab.left < viewport.left ? tab.left - viewport.left : tab.right > viewport.right ? tab.right - viewport.right : 0
      if (Math.abs(delta) > .5) strip.scrollLeft += delta
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(strip); observer.observe(active); reveal()
    return () => observer.disconnect()
  }, [reference, identity])
}
