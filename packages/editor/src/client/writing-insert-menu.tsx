import { useEffect, useId, useRef, useState } from 'react'
import { Menu } from '@deepseek-ai/dsh-client-ui-primitives'
import type { Translate } from '@rove/runtime/i18n'
import { WritingIcon } from './writing-toolbar.js'
import css from './writing-toolbar.module.css'

export interface WritingInsertItem { id: string; label: string; run(): void; disabled?: boolean }
export function WritingInsertMenu({ t, items, disabled }: { t: Translate; items: WritingInsertItem[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false), trigger = useRef<HTMLButtonElement>(null), id = useId()
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => {
      if (document.activeElement !== trigger.current && document.activeElement !== document.body) return
      document.querySelector<HTMLElement>(`[data-writing-menu="${id}"]`)?.closest<HTMLButtonElement>('button')?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [open, id])
  useEffect(() => { if (disabled) setOpen(false) }, [disabled])
  return <span onKeyDown={event => {
    if (open && event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus()
    }
  }}><Menu open={open && !disabled} portal autoFocus compact align="end"
    items={items.map(item => ({ id: item.id, disabled: item.disabled, label: <span data-writing-menu={id}>{item.label}</span> }))}
    onClose={() => setOpen(false)} onSelect={id => {
      setOpen(false)
      items.find(item => item.id === id)?.run()
    }} anchor={<button ref={trigger} type="button" disabled={disabled} aria-label={t('Insert content')} title={t('Insert content')} aria-haspopup="menu" aria-expanded={open}
      onClick={() => setOpen(value => !value)} onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); setOpen(true) }
      }}><WritingIcon name="insert" /><span className={css.insertLabel}>{t('Insert')}</span></button>} /></span>
}
