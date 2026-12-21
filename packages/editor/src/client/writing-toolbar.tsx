import type { ReactNode } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import css from './writing-toolbar.module.css'

export type WritingStyle = 'paragraph' | 'h1' | 'h2' | 'h3' | 'bullet' | 'number' | 'check' | 'quote'
export const writingStyles = [
  ['paragraph', 'Body text'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'],
  ['bullet', 'Bulleted list'], ['number', 'Numbered list'], ['check', 'Checklist'], ['quote', 'Block quote'],
] as const
const paths = {
  bold: 'M6 3h6a4 4 0 0 1 0 8H6m0 0h7a4.5 4.5 0 0 1 0 9H6V3',
  italic: 'M10 4h10M4 20h10M15 4 9 20',
  bullet: 'M9 6h12M9 12h12M9 18h12M3 6h.1M3 12h.1M3 18h.1',
  check: 'M10 6h11M10 12h11M10 18h11m-20-6 2 2 4-5',
  link: 'm10 13 4-4m-6 7-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 1 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0',
  insert: 'M12 5v14M5 12h14',
}
export function WritingIcon({ name }: { name: keyof typeof paths }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}

/** One quiet, editor-local surface. Editing engines keep selection and history. */
export function WritingToolbar({ t, style, bold, italic, disabled, blockDisabled, inlineDisabled, setStyle, format, link, insert, focus }: {
  t: Translate; style: string; bold: boolean | 'mixed'; italic: boolean | 'mixed'; disabled?: boolean; blockDisabled?: boolean; inlineDisabled?: boolean;
  setStyle(style: WritingStyle): void; format(kind: 'bold' | 'italic'): void; link(): void; insert: ReactNode; focus(): void;
}) {
  const button = (name: 'bold' | 'italic' | 'bullet' | 'check' | 'link', label: Parameters<Translate>[0], run: () => void, pressed?: boolean | 'mixed') =>
    <button type="button" title={t(label, {} as never)} aria-label={t(label, {} as never)} aria-pressed={pressed}
      disabled={disabled || (name === 'bullet' || name === 'check' ? blockDisabled : inlineDisabled)}
      onMouseDown={event => { if (event.button === 0) event.preventDefault() }} onClick={run}><WritingIcon name={name} /></button>
  return <div className={css.toolbar} role="toolbar" aria-label={t('Writing tools')} onKeyDown={event => {
    if (event.nativeEvent.isComposing || event.target instanceof HTMLSelectElement || (event.target as Element).closest('[role=menu]')) return
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); focus(); return }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled)')]
    const index = controls.indexOf(event.target as HTMLElement)
    if (index < 0) return
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? controls.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + controls.length) % controls.length
    controls[next]?.focus(); event.preventDefault(); event.stopPropagation()
  }}>
    <select aria-label={t('Text style')} title={t('Text style')} value={style} disabled={disabled || blockDisabled} onChange={event => setStyle(event.target.value as WritingStyle)}>
      {!writingStyles.some(([value]) => value === style) && <option value={style}>{t('Text style')}</option>}
      {writingStyles.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
    </select>
    <span className={css.group}>
      {button('bold', 'Bold', () => format('bold'), bold)}
      {button('italic', 'Italic', () => format('italic'), italic)}
    </span>
    <span className={css.group}>
      {button('bullet', 'Bulleted list', () => setStyle(style === 'bullet' ? 'paragraph' : 'bullet'), style === 'bullet')}
      {button('check', 'Checklist', () => setStyle(style === 'check' ? 'paragraph' : 'check'), style === 'check')}
      {button('link', 'Insert or edit link', link)}
    </span>
    {insert}
  </div>
}
