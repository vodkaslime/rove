import { useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useAnchoredPosition } from '@deepseek-ai/dsh-client-ui-primitives'

/** Native top-layer painting preserves local theme and dialog focus ownership;
 * the original Harness hook keeps the panel anchored and inside the viewport. */
export function MemoPopover({ className, summary, label, title, children, detailsRef, onOpen }: {
  className: string; summary: ReactNode; label?: string; title?: string; children: ReactNode;
  detailsRef?: RefObject<HTMLDetailsElement | null>; onOpen?(): void;
}) {
  const local = useRef<HTMLDetailsElement>(null), details = detailsRef ?? local
  const anchor = useRef<HTMLElement>(null), panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false), id = useId()
  useLayoutEffect(() => {
    const node = panel.current
    if (!node) return
    if (open) node.showPopover(); else if (node.matches(':popover-open')) node.hidePopover()
    return () => { if (node.matches(':popover-open')) node.hidePopover() }
  }, [open])
  const position = useAnchoredPosition({ open, anchorRef: anchor, panelRef: panel, gap: 5, margin: 8 })
  useLayoutEffect(() => {
    if (!open || !anchor.current) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => !entry.isIntersecting) && details.current) details.current.open = false
    })
    observer.observe(anchor.current); return () => observer.disconnect()
  }, [open, details])
  return <details ref={details} className={`memo-popover ${className}`} onToggle={event => {
    if (event.target !== event.currentTarget) return
    setOpen(event.currentTarget.open)
    if (event.currentTarget.open) onOpen?.()
  }} onKeyDownCapture={event => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing || !details.current?.open) return
    event.preventDefault(); event.stopPropagation(); details.current.open = false; anchor.current?.focus({ preventScroll: true })
  }}>
    <summary ref={anchor} aria-label={label} title={title ?? label} aria-expanded={open} aria-controls={id}>{summary}</summary>
    <div ref={panel} id={id} className="memo-popover-body" popover="auto" style={{ ...position, visibility: open && !position ? 'hidden' : undefined }} onToggle={event => {
      if (event.target === event.currentTarget && !event.currentTarget.matches(':popover-open') && details.current) details.current.open = false
    }}>{children}</div>
  </details>
}
