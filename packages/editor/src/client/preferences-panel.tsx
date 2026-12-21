import { useEffect, useRef } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import { EditorPreferences } from './preferences.js'
import css from './editor.module.css'

/** The same settings surface for rich documents, live Markdown and source. */
export function EditorSettingsPanel({ editor, t, document, files, opener, close }: {
  editor: EditorController; t: Translate; document?: boolean; files?: boolean; opener?: HTMLElement | null; close(): void;
}) {
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    const node = panel.current, active = window.document.activeElement
    const previous = active instanceof HTMLElement && active !== window.document.body
      ? active.closest('details:not([open])')?.querySelector('summary') ?? active : opener
    node?.querySelector<HTMLSelectElement>('select')?.focus({ preventScroll: true })
    return () => {
      const target = previous instanceof HTMLElement && previous.isConnected && previous.getClientRects().length ? previous : opener
      if (target?.isConnected && (window.document.activeElement === window.document.body || node?.contains(window.document.activeElement))) target.focus({ preventScroll: true })
    }
  }, [])
  return <aside ref={panel} className={`${css.drawer} ${css.settingsDrawer}`} aria-label={t('Editor settings')} onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); close() }
  }}>
    <header><strong>{t('Editor settings')}</strong><button className={css.icon} aria-label={t('Close editor panel')} onClick={close}>×</button></header>
    <div className={css.preferenceBody}><EditorPreferences editor={editor} t={t} document={document} files={files} /></div>
  </aside>
}
