import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Menu, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'

export type WorkbenchIcon = 'plus' | 'chevron' | 'more' | 'terminal' | 'grid' | 'layout' | 'split' | 'stack' | 'search' | 'close' | 'chat' | 'history' | 'folder' | 'globe' | 'settings' | 'maximize' | 'restore' | 'play' | 'stop' | 'star' | 'refresh'
  | 'module' | 'workspace' | 'editor' | 'note' | 'activity' | 'kitty' | 'quake' | 'party-popper' | 'media' | 'mail' | 'guitar' | 'snake'

/** One line-icon vocabulary for the native workbench. */
export function Icon({ name }: { name: WorkbenchIcon }) {
  const paths: Record<WorkbenchIcon, ReactNode> = {
    play: <path d="m5 3 8 5-8 5V3Z" />,
    stop: <rect x="4" y="4" width="8" height="8" rx="1" />,
    star: <path d="m8 2 1.8 3.7 4.2.6-3 2.9.7 4.1L8 11.4l-3.7 1.9.7-4.1-3-2.9 4.2-.6L8 2Z" />,
    refresh: <><path d="M13 6A5.3 5.3 0 1 0 13 11M13 2v4H9" /></>,
    plus: <path d="M8 3v10M3 8h10" />,
    chevron: <path d="m4 6 4 4 4-4" />,
    more: <><circle cx="3" cy="8" r=".7" /><circle cx="8" cy="8" r=".7" /><circle cx="13" cy="8" r=".7" /></>,
    terminal: <><path d="m3 4 4 4-4 4m6 0h4" /></>,
    grid: <><rect x="2" y="2" width="4" height="4" rx=".7" /><rect x="10" y="2" width="4" height="4" rx=".7" /><rect x="2" y="10" width="4" height="4" rx=".7" /><rect x="10" y="10" width="4" height="4" rx=".7" /></>,
    layout: <><rect x="2" y="2" width="12" height="12" rx="2" /><path d="M2 6h12M10 6v8" /></>,
    split: <><rect x="2" y="2" width="12" height="12" rx="2" /><path d="M8 2v12" /></>,
    stack: <><rect x="2" y="2" width="12" height="12" rx="2" /><path d="M2 8h12" /></>,
    search: <><circle cx="7" cy="7" r="4" /><path d="m10 10 4 4" /></>,
    close: <path d="m4 4 8 8m0-8-8 8" />,
    chat: <path d="M3 2h10a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H7l-4 3v-3H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Z" />,
    history: <><path d="M2 7a6 6 0 1 1 1 4M2 3v4h4m2-3v4l3 2" /></>,
    folder: <path d="M2 4h5l2 2h5v7H2V4Zm0 0V2h5l2 2h5v2" />,
    globe: <><circle cx="8" cy="8" r="6" /><ellipse cx="8" cy="8" rx="2.5" ry="6" /><path d="M2 8h12" /></>,
    settings: <><path d="M2 4h12M2 8h12M2 12h12M5 2v4m6 0v4m-5 0v4" /></>,
    maximize: <path d="M9 2h5v5M2 9v5h5m7-12L9 7m-7 7 5-5" />,
    restore: <path d="M14 2 9 7m0-5v5h5M2 14l5-5m-5 0h5v5" />,
    module: <><rect x="2.5" y="2.5" width="11" height="11" rx="2" /><path d="M5.5 8h5M8 5.5v5" /></>,
    workspace: <><path d="M2 5.5 8 2l6 3.5v5L8 14l-6-3.5v-5Z" /><path d="m5 7 3 1.8L11 7M8 8.8V12" /></>,
    editor: <><path d="m3 11.5-.5 2 2-.5L12.8 4.7a1.8 1.8 0 0 0-2.5-2.5L2 10.5" /><path d="m9.5 3.5 3 3" /></>,
    note: <><rect x="3" y="2" width="10" height="12" rx="1.5" /><path d="M5.5 6h5M5.5 8.5h5M5.5 11h3" /></>,
    activity: <path d="M2 8h2.2l1.5-4 3 8 1.6-4H14" />,
    kitty: <><path d="m3 6 1-3 3 2a5.3 5.3 0 0 1 2 0l3-2 1 3a5 5 0 1 1-10 0Z" /><path d="M6 8h.01M10 8h.01M7 10.5h2" /></>,
    quake: <path d="m8 2 1.2 4.2L13 8l-3.8 1.8L8 14l-1.2-4.2L3 8l3.8-1.8L8 2Z" />,
    'party-popper': <><path d="m3 12 3-3" /><path d="m5 14 3-3" /><path d="m6 8 5 5 2-2-5-5Z" /><path d="m10 3 .5 1.5L12 5l-1.5.5L10 7l-.5-1.5L8 5l1.5-.5L10 3ZM4 3l.4 1.1L5.5 4.5l-1.1.4L4 6l-.4-1.1-1.1-.4 1.1-.4L4 3Z" /></>,
    media: <><path d="M3 3.5h10v9H3z" /><path d="m6.5 6 3.5 2-3.5 2V6Z" /></>,
    mail: <><rect x="2" y="3.5" width="12" height="9" rx="1.5" /><path d="m3 5 5 4 5-4" /></>,
    guitar: <><path d="M3 11.5c0-1.4 1.1-2.5 2.5-2.5S8 10.1 8 11.5 6.9 14 5.5 14 3 12.9 3 11.5Z" /><path d="m7.2 10.4 5.1-5.1M9.4 8.2l2.4 2.4M11 4l1.2 1.2M12.5 2.5l1 1" /></>,
    snake: <><path d="M4 4h4a2 2 0 0 1 0 4H6a2 2 0 0 0 0 4h4a2 2 0 0 0 0-4H8" /><path d="M4 4h.01M12 12h.01" /></>,
  }
  return <svg className="workbench-icon" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

export type WorkbenchAction = { id: string; label: string; icon?: WorkbenchIcon; shortcut?: string; disabled?: boolean; danger?: boolean; run(): void }
  | { id: string; type: 'separator' }
  | { id: string; type: 'label'; text: string }

/** Presentation-only adapter to Harness's accessible, portaled menu. */
export function ActionMenu({ label, children, actions, className = '', side = 'bottom', onOpen }: {
  label: string; children?: ReactNode; actions: WorkbenchAction[]; className?: string; side?: 'top' | 'bottom'; onOpen?(): void
}) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    // Harness measures portal menus while hidden. Focus after placement, once;
    // do not take focus back if the user has already moved to another control.
    const frame = requestAnimationFrame(() => {
      if (document.activeElement !== trigger.current && document.activeElement !== document.body) return
      const rows = document.querySelectorAll<HTMLElement>(`[data-workbench-menu="${id}"]`)
      Array.from(rows).map(row => row.closest<HTMLButtonElement>('button')).find(button => button && !button.disabled)?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [open, id])
  const items: MenuEntry[] = actions.map(action => 'type' in action ? action : {
    id: action.id, disabled: action.disabled, danger: action.danger,
    icon: action.icon && <Icon name={action.icon} />,
    label: <span className="workbench-menu-label" data-workbench-menu={id}><span>{action.label}</span>{action.shortcut && <kbd>{action.shortcut.replace('Mod', navigator.platform.includes('Mac') ? '⌘' : 'Ctrl')}</kbd>}</span>,
  })
  const show = () => { onOpen?.(); setOpen(true) }
  return <span className="workbench-menu" onKeyDown={event => {
    if (open && event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus()
    }
  }}><Menu open={open} portal autoFocus compact align="end" side={side} items={items}
    onClose={() => setOpen(false)} onSelect={id => {
      setOpen(false)
      trigger.current?.focus()
      const action = actions.find(action => action.id === id)
      if (action && !('type' in action)) action.run()
    }} anchor={<button ref={trigger} type="button" className={`workbench-button ${className}`} aria-label={label} title={label}
      aria-haspopup="menu" aria-expanded={open} onClick={() => open ? setOpen(false) : show()}
      onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); show() } }}>
      {children ?? <Icon name="more" />}
    </button>} /></span>
}
