import { useEffect, useMemo, useRef } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import { markdownOutline, markdownStatistics } from '../shared/markdown-reading.js'
import { StatisticsValues } from './document-statistics.js'
import css from './editor.module.css'
import documentCss from './document.module.css'

export function MarkdownReadingPanel({ editor, text, path, mode, language, t, close, reveal }: {
  editor: EditorController; text: string; path: string; mode: 'outline' | 'statistics'; language: string; t: Translate; close(): void; reveal(anchor: string): void;
}) {
  const panel = useRef<HTMLElement>(null)
  const headings = useMemo(() => mode === 'outline' ? markdownOutline(text) : [], [text, mode])
  const statistics = useMemo(() => mode === 'statistics' ? markdownStatistics(text, language, path) : undefined, [text, mode, language, path])
  useEffect(() => {
    const node = panel.current, active = window.document.activeElement
    const previous = active instanceof HTMLElement ? active.closest('details:not([open])')?.querySelector('summary') ?? active : undefined
    node?.querySelector<HTMLButtonElement>('nav button, header button')?.focus({ preventScroll: true })
    return () => { if (previous?.isConnected && (window.document.activeElement === window.document.body || node?.contains(window.document.activeElement))) previous.focus({ preventScroll: true }) }
  }, [mode, editor])
  const label = t(mode === 'outline' ? 'Document outline' : 'Document statistics')
  return <aside ref={panel} className={`${css.drawer} ${css.settingsDrawer}`} aria-label={label} onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); close() }
  }}>
    <header><strong>{label}</strong><button className={css.icon} aria-label={t('Close editor panel')} onClick={close}>×</button></header>
    <div className={css.preferenceBody}>
      {mode === 'outline' && <nav className={documentCss.outline} aria-label={label}>{headings.map(row => <button key={row.anchor} style={{ paddingInlineStart: 6 + (row.level - 1) * 12 }} onClick={() => reveal(row.anchor)}>{row.title || t('Untitled')}</button>)}{!headings.length && <p>{t('Add headings to navigate this document.')}</p>}</nav>}
      {statistics && <><StatisticsValues stats={statistics} language={language} t={t} /><p className={documentCss.help}>{t('Counts include headings, body text, code, table cells and image descriptions. Markdown syntax, link destinations, properties, HTML and formulas are excluded.')}</p><p className={documentCss.help}>{t('Reading time is an estimate at 200 words per minute. Word boundaries follow the selected language.')}</p></>}
    </div>
  </aside>
}
