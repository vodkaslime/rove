import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject, type SyntheticEvent, type KeyboardEvent } from 'react'
import { useAnchoredPosition } from '@deepseek-ai/dsh-client-ui-primitives'

/** Native details menus dismiss when another control receives pointer or focus. */
export function useEditorMenu(ref: RefObject<HTMLDetailsElement | null>) {
  const anchor = useRef<HTMLElement>(null), panel = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<HTMLElement | null>(null)
  const [open, setOpen] = useState(false)
  const position = useAnchoredPosition({ open, anchorRef: anchor, panelRef: panel, gap: 5, margin: 8 })
  const close = () => {
    pendingFocus.current = null
    if (ref.current) ref.current.open = false
    if (panel.current?.matches(':popover-open')) panel.current.hidePopover()
    setOpen(false)
  }
  useLayoutEffect(() => {
    if (!open || !position || !pendingFocus.current) return
    pendingFocus.current.focus({ preventScroll: true }); pendingFocus.current = null
  }, [open, position])
  useLayoutEffect(() => {
    if (!open || !anchor.current) return
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => !entry.isIntersecting)) close() })
    observer.observe(anchor.current); return () => observer.disconnect()
  }, [open])
  useEffect(() => {
    const dismiss = (event: Event) => {
      const menu = ref.current
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false
    }
    document.addEventListener('pointerdown', dismiss, true)
    document.addEventListener('focusin', dismiss, true)
    return () => {
      document.removeEventListener('pointerdown', dismiss, true)
      document.removeEventListener('focusin', dismiss, true)
    }
  }, [ref])
  return {
    focus(element: HTMLElement | undefined) {
      pendingFocus.current = element ?? null
      if (open && position && element) { element.focus({ preventScroll: true }); pendingFocus.current = null }
    },
    onToggle(event: SyntheticEvent<HTMLDetailsElement>) {
      if (event.target !== event.currentTarget) return
      anchor.current = event.currentTarget.querySelector('summary')
      setOpen(event.currentTarget.open)
      if (event.currentTarget.open) panel.current?.showPopover()
      else if (panel.current?.matches(':popover-open')) panel.current.hidePopover()
    },
    onKeyDownCapture(event: KeyboardEvent<HTMLDetailsElement>) {
      if (event.key !== 'Escape' || event.nativeEvent.isComposing || !ref.current?.open) return
      event.preventDefault(); event.stopPropagation(); close(); anchor.current?.focus({ preventScroll: true })
    },
    panel: {
      ref: panel, popover: 'auto' as const,
      // Top-layer painting escapes scroll/containment without moving the DOM,
      // so existing focus, theme and action handlers retain their ownership.
      style: { position: 'fixed', inset: 'auto', insetInline: 'auto', margin: 0, minWidth: 'min(190px, calc(100vw - 16px))', maxWidth: 'calc(100vw - 16px)', boxSizing: 'border-box', overflow: 'auto', display: open ? 'grid' : 'none', visibility: open && !position ? 'hidden' : undefined, ...position } as CSSProperties,
      onToggle(event: SyntheticEvent<HTMLDivElement>) {
        if (event.target === event.currentTarget && !event.currentTarget.matches(':popover-open')) close()
      },
    },
  }
}
