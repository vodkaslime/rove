/** Included in the original Modal and Settings modules by the checked importer. */
function useRoveDialogFocus(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  const previous = useRef<Element | null>(document.activeElement)
  const wasOpen = useRef(false)
  close.current = onClose
  if (open && !wasOpen.current) previous.current = document.activeElement
  wasOpen.current = open
  useEffect(() => {
    const node = ref.current
    if (!open || !node) return
    const restore = previous.current
    const visible = (element: HTMLElement) => element.getClientRects().length > 0
      && getComputedStyle(element).visibility === 'visible' && !element.closest('[inert]')
    // Portaled nested dialogs occur after their owner in the original tree.
    // Native dialogs participate as well, keeping their browser-owned behavior.
    const top = () => Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], dialog[open]'))
      .filter(visible).at(-1) === node
    const controls = () => Array.from(node.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], summary, iframe, [tabindex], [contenteditable="true"]'))
      .filter(element => (element.tabIndex >= 0 || element.isContentEditable && !element.hasAttribute('tabindex')) && !element.matches(':disabled') && visible(element))
    const enter = () => (controls()[0] ?? node).focus()
    if (top() && !node.contains(document.activeElement)) enter()
    const focus = (event: FocusEvent) => {
      if (top() && event.target instanceof Node && !node.contains(event.target)) enter()
    }
    const key = (event: KeyboardEvent) => {
      if (!top() || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') {
        // The original Menu handles its own Escape and returns to its trigger.
        if (Array.from(node.querySelectorAll<HTMLElement>('[role="menu"]')).some(visible)) return
        event.preventDefault()
        event.stopImmediatePropagation()
        close.current()
      } else if (event.key === 'Tab') {
        const items = controls(), current = document.activeElement
        if (!items.length || !items.includes(current as HTMLElement) || (event.shiftKey ? current === items[0] : current === items.at(-1))) {
          event.preventDefault()
          ;(event.shiftKey ? items.at(-1) ?? node : items[0] ?? node).focus()
        }
      }
    }
    document.addEventListener('focusin', focus)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('focusin', focus)
      document.removeEventListener('keydown', key)
      queueMicrotask(() => {
        if (!node.isConnected && restore instanceof HTMLElement && restore.isConnected && !restore.closest('[inert]')) restore.focus()
      })
    }
  }, [open])
  return ref
}
