import { useId, useState, type CSSProperties } from 'react'
import type { Translate } from '@rove/runtime/i18n'
import css from './editor.module.css'

const fonts = [
  { label: 'System font', value: 'system-ui, sans-serif' },
  { label: 'Sans serif', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Serif', value: 'Georgia, "Times New Roman", serif' },
  { label: 'Monospace', value: 'ui-monospace, monospace' },
] as const

export function FontControl({ value, change, t }: { value: string; change(value: string): void; t: Translate }) {
  const [custom, setCustom] = useState(false)
  const selectId = useId(), customId = useId(), helpId = useId()
  const preset = fonts.find(font => font.value === value)
  return <>
    <div className={css.preferenceField}><label htmlFor={selectId}>{t('Font family')}</label><select id={selectId} value={custom || !preset ? 'custom' : preset.value} onChange={event => {
      const value = event.target.value; setCustom(value === 'custom'); if (value !== 'custom') change(value)
    }}>
      {fonts.map(font => <option key={font.value} value={font.value}>{t(font.label)}</option>)}
      <option value="custom">{t('Custom')}</option>
    </select></div>
    {(custom || !preset) && <div className={css.preferenceField}><label htmlFor={customId}>{t('Custom font family')}</label><input id={customId} aria-describedby={helpId} required maxLength={256} value={value} onChange={event => change(event.target.value)} spellCheck={false} />
      <small id={helpId} className={css.help}>{t('Use a font installed on this computer. Unavailable fonts use the next fallback.')}</small>
    </div>}
  </>
}

export function ColorControl({ label, value, variable, change, t }: {
  label: 'Editor background' | 'Editor text color'; value: string; variable: string; change(value: string): void; t: Translate;
}) {
  const id = useId(), valid = /^#[0-9a-fA-F]{6}$/.test(value), swatch = valid ? value : `var(${variable})`
  return <div className={css.preferenceField}>
    <label htmlFor={id}>{t(label)}</label>
    <div className={css.preferenceColor}>
      <input type="color" aria-label={t('Choose {setting}', { setting: t(label) })} title={t('Choose {setting}', { setting: t(label) })}
        value={valid ? value : '#000000'} style={{ '--rove-preference-swatch': swatch, color: swatch } as CSSProperties}
        onClick={event => {
          // Seed the native picker from the resolved theme without persisting an
          // override merely because it was opened. Keyboard activation also clicks.
          if (!valid) {
            const rgb = getComputedStyle(event.currentTarget).color.match(/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/)
            if (rgb) event.currentTarget.value = '#' + rgb.slice(1, 4).map(channel => Number(channel).toString(16).padStart(2, '0')).join('')
          }
        }} onChange={event => change(event.target.value)} />
      <input id={id} placeholder={t('Follow app theme')} pattern="#[0-9a-fA-F]{6}|" maxLength={7} value={value} spellCheck={false} onChange={event => change(event.target.value)} />
      <button type="button" disabled={!value} title={t('Use app theme for {setting}', { setting: t(label) })} aria-label={t('Use app theme for {setting}', { setting: t(label) })} onClick={() => change('')}>{t('Follow theme')}</button>
    </div>
  </div>
}

export function AppearancePreview({ font, size, leading, background, foreground, t }: {
  font: string; size: number; leading: number; background?: string; foreground?: string; t: Translate;
}) {
  return <figure className={css.appearancePreview}>
    <figcaption>{t('Appearance preview')}</figcaption>
    <div aria-label={t('Appearance preview')} role="region" style={{ fontFamily: font, fontSize: Number.isFinite(size) ? Math.min(28, Math.max(10, size)) : undefined,
      lineHeight: Number.isFinite(leading) ? Math.min(2.4, Math.max(1.2, leading)) : undefined, background: /^#[0-9a-fA-F]{6}$/.test(background ?? '') ? background : 'var(--dsw-alias-bg-base)',
      color: /^#[0-9a-fA-F]{6}$/.test(foreground ?? '') ? foreground : 'var(--dsw-alias-label-primary)' }}>{t('A clear space for your words.\nAa Bb 0123')}</div>
    <small className={css.help}>{t('Preview only. Apply to save these settings.')}</small>
  </figure>
}
